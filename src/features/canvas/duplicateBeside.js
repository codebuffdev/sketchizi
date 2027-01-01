/**
 * Where a copy made with Ctrl+D goes. The editor puts it 10 px down and right, on top of the original. Here it goes to the first
 * free place beside it; a copy that was moved by hand and is copied again repeats that step, so a row keeps equal gaps.
 */
export const COPY_GAP = 40;
const NUDGE = 10; // what the editor itself adds
const near = (a, b) => Math.abs(a - b) < 0.5;

/** Box around elements, as they are drawn without rotation. Null when none has a place. */
export function boxOf(elements) {
  const boxes = elements.filter((el) => [el.x, el.y].every(Number.isFinite)).map((el) => {
    const points = Array.isArray(el.points) && el.points.length ? el.points : [[0, 0], [el.width || 0, el.height || 0]];
    const xs = points.map((point) => el.x + point[0]), ys = points.map((point) => el.y + point[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  if (!boxes.length) return null;
  const left = Math.min(...boxes.map((b) => b[0])), top = Math.min(...boxes.map((b) => b[1]));
  return { left, top, right: Math.max(...boxes.map((b) => b[2])), bottom: Math.max(...boxes.map((b) => b[3])) };
}

const moved = (box, dx, dy) => ({ left: box.left + dx, top: box.top + dy, right: box.right + dx, bottom: box.bottom + dy });
const meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const inside = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

/** The step from the original to its copy: right, else below, else left, else above, free and inside `area`. Null when none is. */
export function freeStep(box, others, area) {
  const across = box.right - box.left + COPY_GAP, down = box.bottom - box.top + COPY_GAP;
  for (const [x, y] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
    for (let n = 1; n <= 20; n += 1) {
      const dx = x * across * n, dy = y * down * n, place = moved(box, dx, dy);
      if (area && !inside(place, area)) break;
      if (!others.some((other) => meets(place, other))) return { dx, dy };
    }
  }
  return null;
}

/** What the editor shows, in scene coordinates, without the edges that the bars cover. */
export function visibleArea(state, { top = 56, left = 76, right = 16, bottom = 76 } = {}) {
  const zoom = state?.zoom?.value || 1;
  if (!state?.width || !state?.height) return null;
  return { left: left / zoom - state.scrollX, top: top / zoom - state.scrollY, right: (state.width - right) / zoom - state.scrollX, bottom: (state.height - bottom) / zoom - state.scrollY };
}

/** Keeps the last copy in mind. `place(next, previous, state)` is for the editor's onDuplicate; it returns `next` when this is not Ctrl+D. */
export function createCopyPlacer() {
  let last = null; // { ids, from }: the newest copies and the box they were made from
  return function place(next, previous, state) {
    // Alt+drag also ends here. There the hand says where the copy goes.
    if (!state || state.cursorButton === "down" || state.selectedElementsAreBeingDragged) return next;
    const known = new Set(previous.map((el) => el.id));
    const copies = next.filter((el) => !known.has(el.id) && !el.isDeleted);
    const chosen = previous.filter((el) => !el.isDeleted && (state.selectedElementIds?.[el.id] || state.selectedElementIds?.[el.containerId] || state.selectedElementIds?.[el.frameId]));
    const from = boxOf(chosen), to = boxOf(copies);
    if (!from || !to || !near(to.left - from.left, NUDGE) || !near(to.top - from.top, NUDGE)) return next;
    const ids = chosen.map((el) => el.id).sort().join();
    let step = null;
    if (last?.ids === ids) {
      const dx = from.left - last.from.left, dy = from.top - last.from.top;
      const area = visibleArea(state);
      if ((Math.abs(dx) > 1 || Math.abs(dy) > 1) && (!area || inside(moved(from, dx, dy), area))) step = { dx, dy };
    }
    if (!step) {
      const frameIds = new Set(chosen.map((el) => el.frameId || null));
      const frame = frameIds.size === 1 && chosen[0].frameId ? previous.find((el) => el.id === chosen[0].frameId && !el.isDeleted) : null;
      const skip = new Set(chosen.map((el) => el.id));
      const others = previous.filter((el) => !el.isDeleted && !skip.has(el.id) && !skip.has(el.containerId) && el.id !== frame?.id && !["arrow", "line"].includes(el.type)).map((el) => boxOf([el])).filter(Boolean);
      // A part of a frame stays in its frame: outside it would not be drawn.
      step = freeStep(from, others, frame ? boxOf([frame]) : visibleArea(state));
    }
    last = { ids: copies.map((el) => el.id).sort().join(), from };
    if (!step) return next;
    const copied = new Set(copies.map((el) => el.id));
    return next.map((el) => (copied.has(el.id) ? { ...el, x: el.x + step.dx - NUDGE, y: el.y + step.dy - NUDGE } : el));
  };
}

import { isCommentElement } from "../comments/commentModel.js";

/**
 * Where a dragged selection comes to rest: in line with something near it, or with equal gaps. Pure scene-space math.
 * The caller moves the pointer by the answer, so the selection sits on the line while it is still held.
 */
export const SNAP_PX = 6;           // how near, on screen
const TEXT_SNAP_PX = 10;            // words under words: the usual reason to line up, so it takes less aim
const REACH_PX = 640;               // how far away something may be to line up with
const COLUMN_PX = 2400;             // the left edge counts all the way up and down the screen: a tall picture may stand between
const COLUMN_COST = 2;              // px: something close by wins over the far end of the column
const MIDDLE_COST = 2;              // px: edges win over centres when both are near
const SAME = 0.05;
/** A line that ends where it began is a shape (triangle, hexagon); any other line, arrow or stroke only joins things. */
const isOpen = ({ type, points }) => type === "arrow" || type === "freedraw" || (type === "line"
  && !(points?.length > 2 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1));

/** The upright box around an element: also for lines (x / y is their first point) and for turned shapes. */
export function outerBox(element) {
  const x = Number(element.x) || 0, y = Number(element.y) || 0;
  let left = x, top = y, right = x + (Number(element.width) || 0), bottom = y + (Number(element.height) || 0);
  if (Array.isArray(element.points) && element.points.length) {
    const xs = element.points.map((point) => x + point[0]), ys = element.points.map((point) => y + point[1]);
    left = Math.min(...xs); right = Math.max(...xs); top = Math.min(...ys); bottom = Math.max(...ys);
  }
  const angle = Number(element.angle) || 0;
  if (angle) {
    const cx = (left + right) / 2, cy = (top + bottom) / 2, sin = Math.abs(Math.sin(angle)), cos = Math.abs(Math.cos(angle));
    const w = (right - left) / 2, h = (bottom - top) / 2;
    const halfW = w * cos + h * sin, halfH = w * sin + h * cos;
    left = cx - halfW; right = cx + halfW; top = cy - halfH; bottom = cy + halfH;
  }
  return { left, top, right, bottom };
}

const shifted = (box, dx, dy) => ({ ...box, left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy });

/** The box around what is dragged, or null. One text also brings its baseline, so words of two sizes can stand on one line. */
export function selectionBox(elements, selectedIds) {
  const moving = elements.filter((element) => element && !element.isDeleted && selectedIds.has(element.id));
  if (!moving.length) return null;
  const boxes = moving.map(outerBox);
  const box = {
    left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)),
    right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
  box.text = moving.every((element) => element.type === "text");
  if (moving.length === 1) box.base = baseOf(moving[0]);
  return box;
}

/** From the foot of a one-line text up to its baseline; null for anything else. */
function baseOf(element) {
  if (element.type !== "text" || element.angle || String(element.text || "").includes("\n")) return null;
  return (Number(element.fontSize) || 20) * 0.22;
}

/** What the selection can line up with. Not: what moves along, labels inside shapes, comments, lines and strokes. */
export function snapTargets(elements, selectedIds) {
  return elements.filter((element) => element && !element.isDeleted && !selectedIds.has(element.id) && !isOpen(element)
    && !isCommentElement(element) && !(element.type === "text" && element.containerId) && !(element.frameId && selectedIds.has(element.frameId)))
    .map((element) => ({ ...outerBox(element), base: baseOf(element), text: element.type === "text" }));
}

const AXES = {
  x: { start: "left", end: "right", crossStart: "top", crossEnd: "bottom" },
  y: { start: "top", end: "bottom", crossStart: "left", crossEnd: "right" },
};
const distance = (box, other, { crossStart, crossEnd }) => Math.max(0, other[crossStart] - box[crossEnd], box[crossStart] - other[crossEnd]);
const inTheWay = (box, other, { crossStart, crossEnd }) => Math.min(box[crossEnd], other[crossEnd]) - Math.max(box[crossStart], other[crossStart]) > SAME;
const middle = (box, { start, end }) => (box[start] + box[end]) / 2;

/** The nearest one before and after `box` along an axis, in the same row or column. */
function neighbours(box, targets, axis) {
  let before = null, after = null;
  for (const other of targets) {
    if (other === box || !inTheWay(box, other, axis)) continue;
    if (other[axis.end] <= box[axis.start] + SAME && (!before || other[axis.end] > before[axis.end])) before = other;
    if (other[axis.start] >= box[axis.end] - SAME && (!after || other[axis.start] < after[axis.start])) after = other;
  }
  return { before, after };
}

/** Gaps beside `box` that could be made equal: [the shift it takes, the first gap, the second gap]. */
function equalGaps(box, targets, axis) {
  const { start, end } = axis, size = box[end] - box[start], found = [];
  const { before, after } = neighbours(box, targets, axis);
  const add = (at, gap) => { if (gap > 1) found.push(at - box[start]); };
  if (before && after) { const gap = (after[start] - before[end] - size) / 2; add(before[end] + gap, gap); }
  if (before) { const first = neighbours(before, targets, axis).before; if (first) { const gap = before[start] - first[end]; add(before[end] + gap, gap); } }
  if (after) { const last = neighbours(after, targets, axis).after; if (last) { const gap = last[start] - after[end]; add(after[start] - gap - size, gap); } }
  return found;
}

function bestShift(box, targets, axis, zoom, near) {
  let best = null;
  const offer = (shift, cost, away, reach = near) => {
    if (Math.abs(shift) > reach) return;
    const score = Math.abs(shift) + cost / zoom;
    if (!best || score < best.score - SAME || (score < best.score + SAME && away < best.away)) best = { shift, score, away };
  };
  for (const other of targets) {
    const away = distance(box, other, axis);
    const far = away > REACH_PX / zoom;
    if (far && !(axis === AXES.x && away <= COLUMN_PX / zoom)) continue;
    offer(other[axis.start] - box[axis.start], far ? COLUMN_COST : 0, away, axis === AXES.x && box.text && other.text ? TEXT_SNAP_PX / zoom : near);
    if (far) continue;
    offer(other[axis.end] - box[axis.end], 1, away);
    offer(middle(other, axis) - middle(box, axis), MIDDLE_COST, away);
    if (axis === AXES.y && box.base != null && other.base != null) offer(other.bottom - other.base - (box.bottom - box.base), 0, away);
  }
  for (const shift of equalGaps(box, targets, axis)) offer(shift, 1, 0);
  return best?.shift ?? 0;
}

/** How far to move `box` so that it lines up: { dx, dy }, 0 where nothing is near. */
export function snapShift(box, targets, zoom = 1) {
  const near = SNAP_PX / zoom;
  const dx = bestShift(box, targets, AXES.x, zoom, near);
  // After the sideways step: what stands above it may have changed.
  const dy = bestShift(shifted(box, dx, 0), targets, AXES.y, zoom, near);
  return { dx, dy };
}

/**
 * The lines to show for a box at rest: at most one per direction, from the first to the last thing on it, and the gaps that
 * are equal. Lines: { axis, at, from, to }; gaps: { axis, at, from, to }.
 */
export function restLines(box, targets, zoom = 1) {
  const lines = [], gaps = [];
  for (const [name, axis] of Object.entries(AXES)) {
    const { start, end, crossStart, crossEnd } = axis;
    const near = targets.filter((other) => distance(box, other, axis) <= REACH_PX / zoom);
    const spots = [(b) => b[start], (b) => b[end], (b) => middle(b, axis)];
    if (name === "y" && box.base != null) spots.push((b) => (b.base == null ? NaN : b.bottom - b.base));
    const column = name === "x" ? targets.filter((other) => distance(box, other, axis) <= COLUMN_PX / zoom) : near;
    for (const [index, spot] of spots.entries()) {
      const at = spot(box), on = (index ? near : column).filter((other) => Math.abs(spot(other) - at) < SAME);
      if (!on.length) continue;
      lines.push({ axis: name, at, from: Math.min(box[crossStart], ...on.map((b) => b[crossStart])), to: Math.max(box[crossEnd], ...on.map((b) => b[crossEnd])) });
      break;
    }
    const shift = equalGaps(box, targets, axis).find((value) => Math.abs(value) < SAME);
    if (shift === undefined) continue;
    // The run of equal gaps through this box, one step to each side at most.
    const { before, after } = neighbours(box, targets, axis);
    const pairs = [before && [neighbours(before, targets, axis).before, before], before && [before, box], after && [box, after], after && [after, neighbours(after, targets, axis).after]].filter((pair) => pair?.[0] && pair[1]);
    const sizes = pairs.map(([a, b]) => b[start] - a[end]);
    const own = pairs.map(([a, b], index) => ((a === box || b === box) ? sizes[index] : null)).filter((size) => size != null);
    const size = own.find((value) => sizes.filter((other) => Math.abs(other - value) < SAME * 2).length > 1);
    pairs.forEach(([a, b], index) => {
      if (size === undefined || Math.abs(sizes[index] - size) >= SAME * 2) return;
      gaps.push({ axis: name, at: (Math.max(a[crossStart], b[crossStart]) + Math.min(a[crossEnd], b[crossEnd])) / 2, from: a[end], to: b[start] });
    });
  }
  return { lines, gaps };
}

/* ---- Drawing: the point where something begins, and the one it is pulled to ---- */
export const INDENT = 24;           // px: a text that starts a step in from the one above
const POINT_REACH_PX = 480;
const CLEAR_PX = 24;                // a box around some words, or a line under them, is not pulled onto the words
const MAX_CORNERS = 32;
const LINES = new Set(["line", "arrow"]);

/** What a point can line up with. Lines and arrows also meet the corners and ends of other lines. */
export function pointTargets(elements, tool) {
  const targets = [];
  for (const element of elements) {
    if (!element || element.isDeleted || element.type === "freedraw" || isCommentElement(element) || (element.type === "text" && element.containerId)) continue;
    if (isOpen(element) && !LINES.has(tool)) continue;
    const corners = LINES.has(tool) && Array.isArray(element.points) && !element.angle && element.points.length <= MAX_CORNERS
      ? element.points.map(([x, y]) => [element.x + x, element.y + y]) : null;
    targets.push({ ...outerBox(element), text: element.type === "text", open: isOpen(element), corners });
  }
  return targets;
}

/** Where on `target` the point may come to stand, along one axis: [place, indent]. */
function placesOn(target, axis, tool, away, zoom) {
  if (tool === "text") return axis === AXES.y ? [] : target.text ? [[target.left], [target.left + INDENT, INDENT]] : [[target.left]];
  const line = LINES.has(tool), far = away >= CLEAR_PX / zoom;
  if (target.start) return far ? [[target[axis.start]]] : [];
  if (target.text && !far && !(line && axis === AXES.x)) return [];
  const corners = target.corners?.map((corner) => [corner[axis === AXES.x ? 0 : 1]]) || [];
  if (target.open) return corners;
  const edges = [[target[axis.start]], [target[axis.end]]];
  if (!line) return edges;
  if (target.text && axis === AXES.y) return [[middle(target, axis)]]; // a line beside words points at their middle
  return target.text && !far ? edges : [...edges, [middle(target, axis)], ...corners];
}

/**
 * The place near `point` that lines up, and what to show for it: { x, y, lines, indent }. `from` is where a line or arrow
 * began, so that it can be drawn level or upright. `steps`: a text may also begin a step in from the one above.
 */
export function snapPoint(point, targets, { tool, zoom = 1, from = null, steps = true } = {}) {
  const near = SNAP_PX / zoom, reach = POINT_REACH_PX / zoom;
  const all = from && LINES.has(tool) ? [...targets, { left: from.x, right: from.x, top: from.y, bottom: from.y, start: true }] : targets;
  const found = {};
  for (const [name, axis] of Object.entries(AXES)) {
    const at = { left: point.x, right: point.x, top: point.y, bottom: point.y };
    let best = null;
    const on = [];
    for (const target of all) {
      const away = distance(at, target, axis);
      const far = away > (target.start ? Infinity : reach);
      if (far && !(tool === "text" && target.text && axis === AXES.x && away <= COLUMN_PX / zoom)) continue;
      for (const [place, indent = 0] of placesOn(target, axis, tool, away, zoom)) {
        if (indent && (far || !steps)) continue;
        const off = Math.abs(place - point[name]);
        if (off > near) continue;
        on.push({ place, target, indent });
        if (!best || off < best.off - SAME || (off < best.off + SAME && away < best.away)) best = { place, off, away, indent };
      }
    }
    if (best) found[name] = { ...best, on: on.filter((one) => Math.abs(one.place - best.place) < SAME).map((one) => one.target) };
  }
  const x = found.x?.place ?? point.x, y = found.y?.place ?? point.y;
  const lines = [], add = (name, at, along, { crossStart, crossEnd }, on) => lines.push({ axis: name, at,
    from: Math.min(along, ...on.map((b) => b[crossStart])), to: Math.max(along, ...on.map((b) => b[crossEnd])) });
  // One step in: the line begins under the words instead of running through them.
  if (found.x?.indent) add("x", x, y, AXES.x, found.x.on.map((b) => (y >= b.bottom ? { top: b.bottom, bottom: b.bottom } : { top: b.top, bottom: b.top })));
  else if (found.x) add("x", x, y, AXES.x, found.x.on);
  if (found.y) add("y", y, x, AXES.y, found.y.on);
  return { x, y, lines, indent: found.x?.indent ? { axis: "x", at: y, from: x - found.x.indent, to: x } : null };
}

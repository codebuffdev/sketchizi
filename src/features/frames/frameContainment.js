// Storyboards keep everything inside frames. Two layers enforce it:
//  1. a pointer guard refuses to *start* drawing / writing / inserting outside every frame, and
//  2. a settle pass moves anything that still ends up wholly outside (drag, paste, dropped image,
//     undo...) back into the nearest frame, together with its group and bound text.
// This file is the pure geometry; useFrameContainment.js wires it to the canvas.

const FRAME_TYPES = new Set(["frame", "magicframe"]);

// Tools that never create content. Everything else (shapes, arrows, text, images, embeds, custom
// tools such as notes) is a creating tool and is refused outside frames.
const NON_CREATING_TOOLS = new Set(["selection", "lasso", "hand", "eraser", "laser", "frame", "magicframe"]);

export const isCreatingTool = (toolType) => !NON_CREATING_TOOLS.has(String(toolType || "selection"));

export const isFrameElement = (element) => FRAME_TYPES.has(element?.type);

export function pointInFrames(frames, point, padding = 0) {
  return frames.some((frame) =>
    point.x >= frame.x - padding && point.x <= frame.x + frame.width + padding &&
    point.y >= frame.y - padding && point.y <= frame.y + frame.height + padding);
}

/** Client px -> scene point (the inverse of getFrameScreenRect). */
export function clientToScene(appState, clientX, clientY) {
  const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
  return {
    x: (clientX - (Number(appState.offsetLeft) || 0)) / zoom - (Number(appState.scrollX) || 0),
    y: (clientY - (Number(appState.offsetTop) || 0)) / zoom - (Number(appState.scrollY) || 0),
  };
}

/** Axis-aligned scene bounds of one element (linear shapes use their points). */
export function elementBounds(element) {
  const x = Number(element.x) || 0;
  const y = Number(element.y) || 0;
  const points = Array.isArray(element.points) && element.points.length ? element.points : null;
  if (points) {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return { left: x + Math.min(...xs), top: y + Math.min(...ys), right: x + Math.max(...xs), bottom: y + Math.max(...ys) };
  }
  const width = Number(element.width) || 0;
  const height = Number(element.height) || 0;
  return { left: Math.min(x, x + width), top: Math.min(y, y + height), right: Math.max(x, x + width), bottom: Math.max(y, y + height) };
}

const union = (a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) });
const frameBounds = (frame) => ({ left: frame.x, top: frame.y, right: frame.x + frame.width, bottom: frame.y + frame.height });
const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/**
 * Elements (with their group-mates and bound text) lying wholly outside every frame, and how far to
 * move each unit so it sits inside the nearest frame.
 *
 * @returns {Map<string,{dx:number,dy:number,frameId:string}>} element id -> move
 */
export function planStrayMoves(elements, frames) {
  const moves = new Map();
  if (!frames.length) return moves;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const frameBoxes = frames.map((frame) => ({ frame, box: frameBounds(frame) }));

  const units = new Map(); // unit key -> element[]
  for (const element of elements) {
    if (element.isDeleted || isFrameElement(element)) continue;
    const owner = element.containerId ? byId.get(element.containerId) || element : element; // bound text follows its container
    const groups = owner.groupIds;
    const key = groups?.length ? `g:${groups[groups.length - 1]}` : `e:${owner.id}`;
    if (!units.has(key)) units.set(key, []);
    units.get(key).push(element);
  }

  for (const members of units.values()) {
    const box = members.map(elementBounds).reduce(union);
    if (frameBoxes.some(({ box: frameBox }) => intersects(box, frameBox))) continue; // touches a frame: fine

    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    let best = frameBoxes[0];
    let bestDistance = Infinity;
    for (const candidate of frameBoxes) {
      const dist = Math.hypot((candidate.box.left + candidate.box.right) / 2 - cx, (candidate.box.top + candidate.box.bottom) / 2 - cy);
      if (dist < bestDistance) { bestDistance = dist; best = candidate; }
    }
    const width = box.right - box.left;
    const height = box.bottom - box.top;
    const fit = (low, high, size, current) => (size >= high - low ? low : Math.min(Math.max(current, low), high - size));
    const targetLeft = fit(best.box.left, best.box.right, width, box.left);
    const targetTop = fit(best.box.top, best.box.bottom, height, box.top);
    const move = { dx: targetLeft - box.left, dy: targetTop - box.top, frameId: best.frame.id };
    for (const member of members) moves.set(member.id, move);
  }
  return moves;
}

/** New element objects with the planned moves applied (bumped so Excalidraw sees the change). */
export function applyStrayMoves(elements, moves) {
  if (!moves.size) return elements;
  return elements.map((element) => {
    const move = moves.get(element.id);
    if (!move) return element;
    return {
      ...element,
      x: element.x + move.dx,
      y: element.y + move.dy,
      frameId: move.frameId,
      version: (element.version || 0) + 1,
      versionNonce: Math.floor(Math.random() * 2 ** 31),
      updated: Date.now(),
    };
  });
}

/**
 * Frames are the storyboard's pages, so a bulk delete (select-all + Delete, Cut, the dock's trash)
 * must clear their *content* but never the frames themselves, and the last frame can never go.
 * Deleting exactly one frame while others remain is still allowed (removing a page on purpose).
 *
 * @param {Set<string>} knownAlive  ids of frames that were alive at the previous check
 * @returns {{ restoreIds: Set<string>, reason: "bulk"|"last"|null }}
 */
export function planFrameRestore(knownAlive, elements) {
  const frames = elements.filter(isFrameElement);
  const aliveCount = frames.filter((frame) => !frame.isDeleted).length;
  const newlyDeleted = frames.filter((frame) => frame.isDeleted && knownAlive.has(frame.id));
  if (!newlyDeleted.length) return { restoreIds: new Set(), reason: null };
  if (aliveCount === 0) {
    return { restoreIds: new Set(newlyDeleted.map((frame) => frame.id)), reason: newlyDeleted.length > 1 ? "bulk" : "last" };
  }
  if (newlyDeleted.length >= 2) return { restoreIds: new Set(newlyDeleted.map((frame) => frame.id)), reason: "bulk" };
  return { restoreIds: new Set(), reason: null };
}

/** Same elements with the given frames brought back (bumped so Excalidraw sees the change). */
export function restoreFrames(elements, restoreIds) {
  if (!restoreIds.size) return elements;
  return elements.map((element) => (restoreIds.has(element.id)
    ? { ...element, isDeleted: false, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() }
    : element));
}

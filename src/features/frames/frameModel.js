// Frames workspace mode: pure model helpers.
//
// A Frames tab is an Infinity-style board whose content is organised into
// native Excalidraw `frame` elements (a storyboard / walkthrough). Nothing here
// imports Excalidraw so it stays unit-testable in plain Node.

export const FRAMES_TAB_TYPE = "frames";
export const FRAME_ORDER_KEY = "frameOrder";
export const PAGE_MARKER = "sketchiziPage"; // Pages-mode frames are never part of a Frames board.

export const DEFAULT_FRAME_SIZE = Object.freeze({ width: 1280, height: 720 });
export const FRAME_GAP = 120;
// Fraction of the viewport the active frame fills when navigated to.
export const FRAME_FIT_FACTOR = 0.82;

const isLiveFrame = (element) =>
  Boolean(element) && element.type === "frame" && !element.isDeleted && !element.customData?.[PAGE_MARKER];

/**
 * Storyboard order: frames carrying an explicit `frameOrder` come first (sorted
 * by it); user-drawn frames without one follow in reading order (rows top to
 * bottom, left to right within a row).
 */
export function getBoardFrames(elements) {
  const frames = (Array.isArray(elements) ? elements : []).filter(isLiveFrame);
  const ordered = frames
    .filter((frame) => Number.isFinite(frame.customData?.[FRAME_ORDER_KEY]))
    .sort((a, b) => a.customData[FRAME_ORDER_KEY] - b.customData[FRAME_ORDER_KEY] || a.x - b.x);
  const unordered = frames.filter((frame) => !Number.isFinite(frame.customData?.[FRAME_ORDER_KEY]));
  const rowHeight = unordered.length ? Math.max(1, Math.min(...unordered.map((frame) => frame.height || 1)) / 2) : 1;
  unordered.sort((a, b) => {
    const rowA = Math.round(a.y / rowHeight);
    const rowB = Math.round(b.y / rowHeight);
    return rowA - rowB || a.x - b.x;
  });
  return [...ordered, ...unordered];
}

export function getFrameLabel(frame, index) {
  const name = typeof frame?.name === "string" ? frame.name.trim() : "";
  return name || `Frame ${index + 1}`;
}

export const formatFrameCounter = (index, total) =>
  `${String(Math.max(0, index) + 1).padStart(2, "0")}/${String(Math.max(0, total)).padStart(2, "0")}`;

/** Next free "Frame N" that does not collide with an existing frame name. */
export function nextFrameName(frames) {
  const used = new Set((frames || []).map((frame, index) => getFrameLabel(frame, index).toLowerCase()));
  let n = (frames?.length || 0) + 1;
  while (used.has(`frame ${n}`)) n += 1;
  return `Frame ${n}`;
}

export function nextFrameOrder(frames) {
  const orders = (frames || []).map((frame) => frame.customData?.[FRAME_ORDER_KEY]).filter(Number.isFinite);
  return (orders.length ? Math.max(...orders) : (frames?.length || 0)) + 1;
}

/**
 * Where a new frame goes: to the right of the right-most frame, top-aligned
 * with it, sized like the reference frame (the active one, else the last).
 */
export function planNewFramePlacement(frames, reference) {
  const list = frames || [];
  const ref = reference || list[list.length - 1];
  const size = ref ? { width: ref.width, height: ref.height } : { ...DEFAULT_FRAME_SIZE };
  if (!list.length) return { x: 0, y: 0, ...size };
  const rightmost = list.reduce((best, frame) => (frame.x + frame.width > best.x + best.width ? frame : best), list[0]);
  return { x: rightmost.x + rightmost.width + FRAME_GAP, y: rightmost.y, ...size };
}

/** Frame that "owns" the viewport: the one containing its centre, else the nearest. */
export function getCurrentFrameIndex(frames, appState) {
  if (!frames?.length) return -1;
  const zoom = Number(appState?.zoom?.value ?? appState?.zoom) || 1;
  const cx = (Number(appState?.width) || 0) / 2 / zoom - (Number(appState?.scrollX) || 0);
  const cy = (Number(appState?.height) || 0) / 2 / zoom - (Number(appState?.scrollY) || 0);
  let best = 0;
  let bestDistance = Infinity;
  frames.forEach((frame, index) => {
    const inside = cx >= frame.x && cx <= frame.x + frame.width && cy >= frame.y && cy <= frame.y + frame.height;
    const distance = inside ? -1 : Math.hypot(frame.x + frame.width / 2 - cx, frame.y + frame.height / 2 - cy);
    if (distance < bestDistance) { best = index; bestDistance = distance; }
  });
  return best;
}

/** Viewport (zoom + scroll) that centres `frame` and fits it into `size`. */
export function getFrameViewport(frame, size, { factor = FRAME_FIT_FACTOR, minZoom = 0.05, maxZoom = 2 } = {}) {
  if (!frame || !(size?.width > 0) || !(size?.height > 0)) return null;
  const fit = Math.min((size.width * factor) / frame.width, (size.height * factor) / frame.height);
  const zoom = Math.min(maxZoom, Math.max(minZoom, fit));
  return {
    zoom,
    scrollX: size.width / (2 * zoom) - (frame.x + frame.width / 2),
    scrollY: size.height / (2 * zoom) - (frame.y + frame.height / 2),
  };
}

/** Fraction-free rectangle of `frame` in client pixels for a given appState (used by the present mask). */
export function getFrameScreenRect(frame, appState) {
  if (!frame || !appState) return null;
  const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
  const left = (Number(appState.offsetLeft) || 0) + (frame.x + (Number(appState.scrollX) || 0)) * zoom;
  const top = (Number(appState.offsetTop) || 0) + (frame.y + (Number(appState.scrollY) || 0)) * zoom;
  return { left, top, width: frame.width * zoom, height: frame.height * zoom };
}

export function isFramesTab(tab) {
  return tab?.type === FRAMES_TAB_TYPE || tab?.mode === FRAMES_TAB_TYPE;
}

// Frames workspace mode: pure model helpers.
//
// A Frames tab is an Infinity-style board whose content is organised into
// native Excalidraw `frame` elements (a storyboard / walkthrough). Nothing here
// imports Excalidraw so it stays unit-testable in plain Node.

export const FRAMES_TAB_TYPE = "frames";
export const FRAME_ORDER_KEY = "frameOrder";

// 960 x 560: a 16:9-ish board ratio.
export const DEFAULT_FRAME_SIZE = Object.freeze({ width: 960, height: 560 });
// Frames sit in one horizontal row (y = 0) with a generous gap. At the edit fit
// (82% of the viewport) the leftover margin is ~105 scene px per side, far below
// the 400px gap, so a neighbouring frame can never bleed into a focused view.
export const FRAME_GAP = 400;
export const FRAME_ROW_Y = 0;
// Fraction of the viewport the active frame fills when navigated to.
export const FRAME_FIT_FACTOR = 0.82;
// Present mode treats the frame as a slide: it fills more of the stage.
export const PRESENT_FIT_FACTOR = 0.92;
// A small frame drawn on a normal canvas still fills the screen when presented.
export const PRESENT_MAX_ZOOM = 10;
export const FRAME_GRID_SIZE = 28;
// Edit mode fits the frame into the band of the *window* between the docked toolbar (top) and the
// contextual tool-options dock (bottom). Measured in client px, then converted to canvas px, because
// the canvas starts below the title bar (offsetTop) while Excalidraw reports the full window height.
export const FRAME_TOOLBAR_GAP = 10;          // clearance under the toolbar (the name label sits beside it)
export const FRAME_DOCK_RESERVE = 64;         // window-bottom strip kept clear for the dock + clearance
export const FRAME_FALLBACK_TOOLBAR_BOTTOM = 108; // title bar (48) + gap (12) + toolbar (~46) + slack
export const FRAME_EDIT_HEIGHT_FACTOR = 1;

/**
 * Canvas-space insets {topInset, bottomInset} for edit-mode fitting.
 * @param {{toolbarBottom?:number, windowHeight:number, offsetTop?:number, canvasHeight:number}} m  client px
 */
export function getEditInsets({ toolbarBottom, windowHeight, offsetTop = 0, canvasHeight }) {
  const topClient = (Number(toolbarBottom) || FRAME_FALLBACK_TOOLBAR_BOTTOM) + FRAME_TOOLBAR_GAP;
  const bottomClient = windowHeight - FRAME_DOCK_RESERVE;
  const topInset = Math.max(0, topClient - offsetTop);
  const bottomInset = Math.max(0, offsetTop + canvasHeight - bottomClient);
  return { topInset, bottomInset };
}

// Camera timing (ms). Reduced-motion users get an instant cut (see frameCamera.js).
export const CAMERA_DURATION_MS = 560;
export const PRESENT_CAMERA_DURATION_MS = 520;

/** Steel-mist canvas backdrops: solid, grid-free `present` surface vs. the `edit` surface. */
export const FRAME_BACKDROP = Object.freeze({
  dark: Object.freeze({ edit: "#0f1115", present: "#090a0d" }),
  light: Object.freeze({ edit: "#f8fafc", present: "#f1f5f9" }),
});
export const getFrameBackdrop = (isDark, presenting = false) =>
  FRAME_BACKDROP[isDark ? "dark" : "light"][presenting ? "present" : "edit"];

const isLiveFrame = (element) =>
  Boolean(element) && element.type === "frame" && !element.isDeleted;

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

/** `ids` with `id` moved to position `to`. */
export function moveFrame(ids, id, to) {
  const rest = ids.filter((other) => other !== id);
  if (rest.length === ids.length) return ids;
  rest.splice(Math.max(0, Math.min(rest.length, to)), 0, id);
  return rest;
}

const bumped = (element) => ({
  ...element,
  version: (Number(element.version) || 0) + 1,
  versionNonce: Math.floor(Math.random() * 2 ** 31),
  updated: Date.now(),
});

/** The elements with the frames numbered as `ids` says. Only frames whose number changes are replaced (and bumped). */
export function reorderFrames(elements, ids) {
  const orders = new Map(ids.map((id, index) => [id, index + 1]));
  return elements.map((element) => {
    const order = orders.get(element.id);
    if (!order || !isLiveFrame(element) || element.customData?.[FRAME_ORDER_KEY] === order) return element;
    return { ...bumped(element), customData: { ...element.customData, [FRAME_ORDER_KEY]: order } };
  });
}

/** The elements with `data` in the customData of the frame `id`. */
export const withFrameData = (elements, id, data) => elements.map((element) =>
  (element.id === id ? { ...bumped(element), customData: { ...element.customData, ...data } } : element));

/**
 * Gives the frames that were just added (`newIds`) their number: "Frame N" when they have no name or, as a copy, the
 * name of another frame, and a place at the end of the slides. Frames without a name from before get theirs too.
 * Returns `elements` itself when there is nothing to change.
 */
export function numberNewFrames(elements, newIds) {
  const board = getBoardFrames(elements);
  const added = (elements || []).filter((element) => isLiveFrame(element) && newIds.has(element.id));
  if (!added.length) return elements;
  const slides = [...board.filter((frame) => !newIds.has(frame.id)), ...added];
  const names = new Map();
  const used = new Set();
  const clean = (frame) => (typeof frame.name === "string" ? frame.name.trim() : "");
  const taken = new Set(slides.filter((frame) => !newIds.has(frame.id)).map((frame) => clean(frame).toLowerCase()).filter(Boolean));
  slides.forEach((frame, index) => {
    const name = clean(frame);
    const own = name.toLowerCase();
    if (name && !used.has(own) && !(newIds.has(frame.id) && taken.has(own))) { used.add(own); return; }
    if (name && !newIds.has(frame.id)) return;
    let n = index + 1;
    while (used.has(`frame ${n}`) || taken.has(`frame ${n}`)) n += 1;
    used.add(`frame ${n}`);
    names.set(frame.id, `Frame ${n}`);
  });
  const ordered = reorderFrames(elements, slides.map((frame) => frame.id));
  let changed = false;
  const next = ordered.map((element, index) => {
    const name = names.get(element.id);
    if (name) { changed = true; return { ...bumped(element), name }; }
    if (element !== elements[index]) changed = true;
    return element;
  });
  return changed ? next : elements;
}

/**
 * Where a new frame goes: strictly in the single row at y = 0, one gap to the
 * right of the last frame (nextFrame.x = lastFrame.x + lastFrame.width + 400).
 * "Last" is the right-most edge, which is the last frame in the normal row and
 * keeps a dragged-out frame from ever being overlapped. Always default-sized.
 */
export function planNewFramePlacement(frames) {
  const list = frames || [];
  const size = { ...DEFAULT_FRAME_SIZE };
  if (!list.length) return { x: 0, y: FRAME_ROW_Y, ...size };
  const last = list.reduce((best, frame) => (frame.x + frame.width > best.x + best.width ? frame : best), list[0]);
  return { x: last.x + last.width + FRAME_GAP, y: FRAME_ROW_Y, ...size };
}

/**
 * Where the next slide of a normal canvas goes: as large as the last one and beside it, or below it when the last two
 * are stacked. It moves on past anything (`boxes`: [minX, minY, maxX, maxY]) that is already there.
 */
export function planNextSlide(slides, boxes = []) {
  const last = slides[slides.length - 1];
  const before = slides[slides.length - 2];
  const { width, height } = last;
  const down = Boolean(before) && last.y >= before.y + before.height && last.x < before.x + before.width && last.x + width > before.x;
  const gap = Math.max(40, Math.round((down ? height : width) / 10));
  let x = down ? last.x : last.x + width + gap;
  let y = down ? last.y + height + gap : last.y;
  for (let tries = 0; tries <= boxes.length; tries += 1) {
    const hit = boxes.filter(([minX, minY, maxX, maxY]) => minX < x + width && maxX > x && minY < y + height && maxY > y);
    if (!hit.length) break;
    if (down) y = Math.max(...hit.map((box) => box[3])) + gap; else x = Math.max(...hit.map((box) => box[2])) + gap;
  }
  return { x, y, width, height };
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

/** Whether several frames all lie wholly on screen, so none of them is the one being looked at. */
export function showsEveryFrame(frames, appState) {
  if (!(frames?.length > 1)) return false;
  const zoom = Number(appState?.zoom?.value ?? appState?.zoom) || 1;
  const left = -(Number(appState?.scrollX) || 0), top = -(Number(appState?.scrollY) || 0);
  const right = left + (Number(appState?.width) || 0) / zoom, bottom = top + (Number(appState?.height) || 0) / zoom;
  return frames.every((frame) => frame.x >= left && frame.y >= top && frame.x + frame.width <= right && frame.y + frame.height <= bottom);
}

/**
 * Viewport (zoom + scroll) that centres `frame` and fits it into `size`.
 * `neighbourGap`: also zoom in far enough that the empty space beside the frame
 * stays narrower than that gap, so an adjacent frame never peeks in on wide
 * windows. The frame always stays fully visible (that wins on ultra-wide screens).
 */
export function getFrameViewport(frame, size, { factor = FRAME_FIT_FACTOR, minZoom = 0.05, maxZoom = 2, neighbourGap = 0, topInset = 0, bottomInset = 0, heightFactor = factor } = {}) {
  if (!frame || !(size?.width > 0) || !(size?.height > 0)) return null;
  // Never let the reserved bands eat more than half the viewport (small windows).
  let inset = Math.max(0, Number(topInset) || 0);
  let bottom = Math.max(0, Number(bottomInset) || 0);
  const reserved = inset + bottom;
  if (reserved > size.height * 0.5) {
    const k = (size.height * 0.5) / reserved;
    inset *= k;
    bottom *= k;
  }
  const availableHeight = size.height - inset - bottom;
  const fit = Math.min((size.width * factor) / frame.width, (availableHeight * heightFactor) / frame.height);
  let zoom = Math.min(maxZoom, Math.max(minZoom, fit));
  if (neighbourGap > 0) {
    const whole = Math.min(size.width / frame.width, availableHeight / frame.height);
    const floor = Math.min(size.width / (frame.width + 2 * neighbourGap), whole);
    zoom = Math.max(zoom, Math.min(floor, maxZoom));
  }
  return {
    zoom,
    scrollX: size.width / (2 * zoom) - (frame.x + frame.width / 2),
    // The frame is centred in the band between the reserved top and bottom insets.
    scrollY: (inset + availableHeight / 2) / zoom - (frame.y + frame.height / 2),
  };
}

/** The whole slide on the screen, as it is presented. */
export const presentViewport = (frame, size) => getFrameViewport(frame, size, {
  factor: PRESENT_FIT_FACTOR, maxZoom: PRESENT_MAX_ZOOM, neighbourGap: FRAME_GAP, heightFactor: PRESENT_FIT_FACTOR,
});

/** Scene point at the centre of the viewport. */
export function getViewportCenter(view, size) {
  const zoom = Number(view?.zoom) || 1;
  return { x: size.width / (2 * zoom) - (Number(view?.scrollX) || 0), y: size.height / (2 * zoom) - (Number(view?.scrollY) || 0) };
}

export function viewportFromCenter(center, zoom, size) {
  return { zoom, scrollX: size.width / (2 * zoom) - center.x, scrollY: size.height / (2 * zoom) - center.y };
}

export const easeInOutCubic = (t) => {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/**
 * Viewport at eased progress `t` between two viewports. The centre travels in a
 * straight line through scene space and zoom changes geometrically, so a hop
 * between frames reads as one smooth horizontal glide with no wobble.
 */
export function interpolateViewport(from, to, t, size) {
  const a = getViewportCenter(from, size);
  const b = getViewportCenter(to, size);
  const z0 = Number(from.zoom) || 1;
  const z1 = Number(to.zoom) || 1;
  const zoom = z0 * Math.pow(z1 / z0, t);
  return viewportFromCenter({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, zoom, size);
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

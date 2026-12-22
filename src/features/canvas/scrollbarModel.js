/**
 * Content-bounded scroll model for the floating canvas scrollbars.
 *
 * Excalidraw's camera: screenX = (sceneX + scrollX) * zoom, so the scene-space
 * range currently visible on an axis is [-scroll, -scroll + viewportPx / zoom].
 * Framework-free so every rule below can be unit-tested in plain Node.
 */

import { elementsVersionKey } from "./elementsVersionKey.js";

export const CONTENT_PADDING = 120; // world units of breathing room around the artwork (floor of the overscroll pad)
// Overscroll: the scrollable range is the artwork's outer edge plus extra room past it, so a 10cm span
// scrolls like 14cm. The ratio is the TOTAL extra (40% of the content span), split evenly across both
// sides of the axis; MIN_EXTRA_SCENE_PX keeps a single small element from getting a degenerate range.
export const OVERSCROLL_MARGIN_RATIO = 0.4;
export const MIN_EXTRA_SCENE_PX = 480;
export const MIN_THUMB_PX = 36;
export const FIT_EPSILON_PX = 0.5; // sub-pixel slack so an exactly-fitting drawing is "fitting"

const isLive = (el) => el && !el.isDeleted && !el.deleted;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Axis-aligned bounds of one element, honouring rotation. */
export function elementBounds(el) {
  const x = num(el.x);
  const y = num(el.y);
  const w = Math.abs(num(el.width));
  const h = Math.abs(num(el.height));
  const angle = num(el.angle);
  if (!angle) return { minX: x, minY: y, maxX: x + w, maxY: y + h };
  const cx = x + w / 2;
  const cy = y + h / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const xs = [];
  const ys = [];
  for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
    xs.push(cx + (px - cx) * cos - (py - cy) * sin);
    ys.push(cy + (px - cx) * sin + (py - cy) * cos);
  }
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * Combined world-space bounding box of every visible element, padded by `padding`.
 * Returns null for an empty canvas (no live elements).
 */
export function computeContentBounds(elements, padding = CONTENT_PADDING) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (const el of elements || []) {
    if (!isLive(el)) continue;
    const b = elementBounds(el);
    if (![b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite)) continue;
    count += 1;
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }
  if (!count) return null;
  return { minX: minX - padding, minY: minY - padding, maxX: maxX + padding, maxY: maxY + padding };
}

/**
 * Per-side padding (world units) for a content span: max(CONTENT_PADDING, max(span * ratio, minExtra) / 2).
 * Pure; never touches element coordinates.
 */
export function overscrollPad(contentSpan, { ratio = OVERSCROLL_MARGIN_RATIO, minExtra = MIN_EXTRA_SCENE_PX, basePadding = CONTENT_PADDING } = {}) {
  const span = Math.max(0, num(contentSpan));
  return Math.max(basePadding, Math.max(span * ratio, minExtra) / 2);
}

/**
 * Scrollable (padded) world bounds: the raw outer edges of the live elements, expanded per axis by
 * overscrollPad(). Returns null for an empty canvas. The raw `content` box is returned alongside so
 * callers (and tests) can tell the artwork from its overscroll margin; elements are never modified.
 */
export function computePaddedScrollBounds(elements, options = {}) {
  const content = computeContentBounds(elements, 0);
  if (!content) return null;
  const padX = overscrollPad(content.maxX - content.minX, options);
  const padY = overscrollPad(content.maxY - content.minY, options);
  const minX = content.minX - padX;
  const maxX = content.maxX + padX;
  const minY = content.minY - padY;
  const maxY = content.maxY + padY;
  return { minX, minY, maxX, maxY, padX, padY, paddedWidth: maxX - minX, paddedHeight: maxY - minY, content };
}

/**
 * One axis of the scrollbar.
 *   min/max     overscroll-padded content extent on this axis (world units), or null when empty
 *   scroll      Excalidraw appState.scrollX / scrollY
 *   viewportPx  size of the canvas on this axis in CSS pixels
 *   zoom        appState.zoom.value
 *
 * enabled = false when the canvas is empty or the (padded) content fits the viewport.
 * Otherwise `top` ranges over [scrollMin, scrollMax] and the thumb maps 0..1 onto that range,
 * so the viewport can never travel past the padded (artwork + overscroll) range, and the thumb reaches
 * 100% of the track exactly at that limit.
 */
export function computeAxis({ min, max, scroll, viewportPx, zoom }) {
  const z = Math.max(0.01, num(zoom) || 1);
  const viewport = Math.max(1, num(viewportPx));
  const top = -num(scroll);
  if (min == null || max == null || !(max > min)) return { enabled: false, reason: "empty", top };
  const contentPx = (max - min) * z;
  if (contentPx <= viewport + FIT_EPSILON_PX) return { enabled: false, reason: "fits", top, contentPx };
  const viewportWorld = viewport / z;
  const scrollMin = min;
  const scrollMax = max - viewportWorld;
  const progress = scrollMax > scrollMin ? Math.max(0, Math.min(1, (top - scrollMin) / (scrollMax - scrollMin))) : 0;
  return {
    enabled: true,
    top,
    scrollMin,
    scrollMax,
    progress,
    thumbRatio: Math.max(0, Math.min(1, viewport / contentPx)),
    viewportWorld,
    contentPx,
  };
}

export const clampScroll = (axis, value) => (axis?.enabled ? Math.max(axis.scrollMin, Math.min(axis.scrollMax, value)) : value);

/** Pixel size of the thumb for a track of `trackPx`. */
export const thumbLength = (axis, trackPx) => Math.min(trackPx, Math.max(MIN_THUMB_PX, trackPx * (axis?.thumbRatio ?? 1)));

/** Camera position (world units) for a thumb progress 0..1. */
export const scrollForProgress = (axis, progress) => axis.scrollMin + Math.max(0, Math.min(1, progress)) * (axis.scrollMax - axis.scrollMin);

// Both scrollbars ask on every frame of a pan, when no element has changed. Elements are edited in place, but every
// edit raises a version.
let lastBounds = null;
function scrollBoundsOf(elements) {
  const versions = elementsVersionKey(elements);
  if (!lastBounds || lastBounds.elements !== elements || lastBounds.versions !== versions) {
    lastBounds = { elements, versions, bounds: computePaddedScrollBounds(elements) };
  }
  return lastBounds.bounds;
}

/** Both axes from the scene + camera. */
export function computeScrollState({ elements, appState = {}, width, height }) {
  const bounds = scrollBoundsOf(elements);
  const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
  return {
    bounds,
    vertical: computeAxis({ min: bounds?.minY, max: bounds?.maxY, scroll: appState.scrollY, viewportPx: height, zoom }),
    horizontal: computeAxis({ min: bounds?.minX, max: bounds?.maxX, scroll: appState.scrollX, viewportPx: width, zoom }),
  };
}

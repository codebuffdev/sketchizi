/** Geometry for the Markdown page minimap. Pure functions: no DOM, so they are unit-tested in tests/markdown-minimap.test.js. */

export const MINIMAP_WIDTH = 96; // outer width of the strip, in CSS px
export const MINIMAP_PAD = 4; // padding each side inside the strip
export const MINIMAP_PREF_KEY = "sketchizi:markdown-minimap";

const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);

/** Horizontal scale: the page (article) width is squeezed into the strip's drawing width. */
export function minimapScaleX(pageWidth, drawWidth = MINIMAP_WIDTH - MINIMAP_PAD * 2) {
  const w = finite(pageWidth);
  return w > 0 ? drawWidth / w : 0;
}

/**
 * Vertical scale. Short pages keep the same scale as the horizontal one (so the picture is true to shape);
 * long pages are squeezed so the whole page always fits in the strip.
 */
export function minimapScaleY({ docHeight, trackHeight, scaleX }) {
  const doc = finite(docHeight);
  const track = finite(trackHeight);
  const sx = finite(scaleX);
  if (doc <= 0 || track <= 0 || sx <= 0) return sx > 0 ? sx : 0;
  return Math.min(sx, track / doc);
}

/** The "you are here" slider: where the visible part of the page sits in the strip. */
export function thumbGeometry({ scrollTop, clientHeight, docHeight, scaleY }) {
  const doc = Math.max(finite(docHeight), 0);
  const view = Math.max(finite(clientHeight), 0);
  const sy = finite(scaleY);
  const maxScroll = Math.max(doc - view, 0);
  const top = clamp(finite(scrollTop), 0, maxScroll) * sy;
  const height = Math.min(view, doc || view) * sy;
  return { top, height: Math.max(height, 0) };
}

/**
 * Scroll position for a pointer at `y` (strip coordinates). `grab` is how far below the slider's top the pointer
 * is when dragging the slider itself; pass null to centre the view on the pointer (a click on empty strip).
 */
export function scrollTopForPointer({ y, scaleY, clientHeight, docHeight, grab = null }) {
  const sy = finite(scaleY);
  if (sy <= 0) return 0;
  const view = Math.max(finite(clientHeight), 0);
  const maxScroll = Math.max(finite(docHeight) - view, 0);
  const target = grab === null ? finite(y) / sy - view / 2 : (finite(y) - finite(grab)) / sy;
  return clamp(target, 0, maxScroll);
}

/** Whether the pointer is on the slider (so a press starts a drag instead of a jump). */
export const hitsThumb = (y, thumb) => y >= thumb.top && y <= thumb.top + thumb.height;

/** Width of the last (partial) text line, as a fraction of the line box, from the character count. */
export function textLineBars({ chars, boxWidth, boxHeight, lineHeight, charWidth }) {
  const len = Math.max(0, Math.floor(finite(chars)));
  if (!len || boxWidth <= 0 || boxHeight <= 0 || lineHeight <= 0 || charWidth <= 0) return [];
  const lines = Math.max(1, Math.round(boxHeight / lineHeight));
  const total = len * charWidth;
  const bars = [];
  for (let i = 0; i < lines; i += 1) {
    const last = i === lines - 1;
    const width = last ? clamp(total - (lines - 1) * boxWidth, charWidth * 2, boxWidth) : boxWidth;
    bars.push({ line: i, width: Math.min(width, boxWidth) });
  }
  return bars;
}

export function readMinimapPref(storage = typeof window !== "undefined" ? window.localStorage : null) {
  try { return storage?.getItem(MINIMAP_PREF_KEY) !== "off"; } catch { return true; }
}
export function writeMinimapPref(on, storage = typeof window !== "undefined" ? window.localStorage : null) {
  try { storage?.setItem(MINIMAP_PREF_KEY, on ? "on" : "off"); } catch { /* private mode: the choice just will not persist */ }
}

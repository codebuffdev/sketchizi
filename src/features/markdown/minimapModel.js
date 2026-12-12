/** Geometry for the Markdown page minimap (VS Code style). Pure functions: no DOM, tested in tests/markdown-minimap.test.js. */

export const MINIMAP_WIDTH = 124; // outer width of the strip, in CSS px
export const MINIMAP_PAD = 6; // padding each side inside the strip
export const MAX_CONTENT_HEIGHT = 8000; // canvas budget: a huge page is squeezed rather than painted without limit
export const MINIMAP_PREF_KEY = "sketchizi:markdown-minimap";

const finite = (n, fallback = 0) => (Number.isFinite(n) ? n : fallback);
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);

/** The page's text column is squeezed into the strip's drawing width. One fixed scale, whatever the page length. */
export function minimapScaleX(contentWidth, drawWidth = MINIMAP_WIDTH - MINIMAP_PAD * 2) {
  const w = finite(contentWidth);
  return w > 0 ? drawWidth / w : 0;
}

/** Same scale vertically, so the picture keeps its shape; only absurdly long pages are squeezed. */
export function minimapScaleY({ docHeight, scaleX, maxHeight = MAX_CONTENT_HEIGHT }) {
  const doc = finite(docHeight);
  const sx = finite(scaleX);
  return doc > 0 && sx > 0 ? Math.min(sx, maxHeight / doc) : sx;
}

/**
 * Where everything sits. A short page is drawn from the top. A page whose miniature is taller than the strip scrolls
 * the miniature along with the editor (offset), so the slider always has room to travel, like VS Code.
 */
export function minimapLayout({ scrollTop, clientHeight, docHeight, trackHeight, scaleY }) {
  const doc = Math.max(finite(docHeight), 0);
  const client = Math.max(finite(clientHeight), 0);
  const track = Math.max(finite(trackHeight), 0);
  const sy = Math.max(finite(scaleY), 0);
  const view = doc ? Math.min(client, doc) : client;
  const maxScroll = Math.max(doc - view, 0);
  const st = clamp(finite(scrollTop), 0, maxScroll);
  const contentHeight = doc * sy;
  const overflow = Math.max(contentHeight - track, 0);
  const fraction = maxScroll > 0 ? st / maxScroll : 0;
  const offset = fraction * overflow;
  return {
    contentHeight, offset, maxScroll, fraction, scaleY: sy, view,
    thumbTop: st * sy - offset,
    thumbHeight: view * sy,
    travel: Math.max(maxScroll * sy - overflow, 0), // how far the slider can move inside the strip
  };
}

/** Whether a pointer (strip coordinates) is on the slider, so a press drags it instead of jumping. */
export const hitsThumb = (y, layout) => y >= layout.thumbTop && y <= layout.thumbTop + layout.thumbHeight;

/** Click on empty strip: centre the view on the spot under the pointer. */
export function scrollTopForPoint(y, layout) {
  if (layout.scaleY <= 0) return 0;
  return clamp((finite(y) + layout.offset) / layout.scaleY - layout.view / 2, 0, layout.maxScroll);
}

/** Dragging the slider: its top edge is at `thumbTop` in the strip. */
export function scrollTopForThumbTop(thumbTop, layout) {
  if (layout.travel <= 0) return 0;
  return clamp(finite(thumbTop) / layout.travel, 0, 1) * layout.maxScroll;
}

/**
 * Lays text out as word-shaped bars (what makes a minimap look like text): words wrap at the box width,
 * so the bars follow the line breaks the page really has. Bars past the box's real line count are dropped.
 */
export function wordBars({ text, boxWidth, boxHeight, lineHeight, charWidth, wrap = true }) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length || !(boxWidth > 0) || !(lineHeight > 0) || !(charWidth > 0)) return [];
  const lines = boxHeight > 0 ? Math.max(1, Math.round(boxHeight / lineHeight)) : Infinity;
  const bars = [];
  let x = 0;
  let line = 0;
  for (const word of words) {
    const width = Math.min(word.length * charWidth, boxWidth);
    if (wrap && x > 0 && x + width > boxWidth) { line += 1; x = 0; }
    if (line >= lines) break;
    bars.push({ line, x, width });
    x += width + charWidth;
  }
  return bars;
}

export function readMinimapPref(storage = typeof window !== "undefined" ? window.localStorage : null) {
  try { return storage?.getItem(MINIMAP_PREF_KEY) !== "off"; } catch { return true; }
}
export function writeMinimapPref(on, storage = typeof window !== "undefined" ? window.localStorage : null) {
  try { storage?.setItem(MINIMAP_PREF_KEY, on ? "on" : "off"); } catch { /* private mode: the choice just will not persist */ }
}

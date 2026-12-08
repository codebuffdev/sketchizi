// Standalone SVG output for SketchIcons (the canvas / catalog render path).
//
// A standalone SVG loaded through an <img> or Excalidraw image element cannot inherit CSS
// `currentColor`, so this path bakes a CONCRETE stroke colour. That single-colour, stroke-only
// artwork is exactly what the Universal Icon Styling Engine's recolour core handles best, and
// the optional per-shape stroke-width override is applied by the same engine (see
// svgRecolorEngine.transformSvgPaint), so the user can restyle colour AND weight afterwards.

import { SKETCH_GLYPHS, isSketchIconName } from "./sketchGlyphs.js";

export const SKETCH_DEFAULT_STROKE_WIDTH = 2;
export const SKETCH_MIN_STROKE_WIDTH = 1;
export const SKETCH_MAX_STROKE_WIDTH = 4;
/** Matches Excalidraw's default ink, so a fresh Sketch icon looks like the rest of a default canvas. */
export const SKETCH_DEFAULT_STROKE = "#1e1e1e";

/** Clamps to [1, 4] in quarter steps; anything non-numeric falls back to the default weight. */
export function clampSketchStrokeWidth(value, fallback = SKETCH_DEFAULT_STROKE_WIDTH) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(SKETCH_MAX_STROKE_WIDTH, Math.max(SKETCH_MIN_STROKE_WIDTH, n));
  return Math.round(clamped * 4) / 4;
}

const attrString = (attrs) => Object.entries(attrs).map(([key, value]) => `${key}="${value}"`).join(" ");

/** The shape elements of a glyph as SVG markup (shared by the React component's tests). */
export function sketchShapesMarkup(name) {
  if (!isSketchIconName(name)) return "";
  return SKETCH_GLYPHS[name].shapes.map(([tag, attrs]) => `<${tag} ${attrString(attrs)}/>`).join("");
}

/**
 * Standalone SVG text for a glyph.
 * options: { strokeWidth = 2, color = "#1e1e1e", size = 96 }
 * Unknown names return null so callers can never render a blank, unrecoverable icon.
 */
export function sketchIconSvg(name, { strokeWidth = SKETCH_DEFAULT_STROKE_WIDTH, color = SKETCH_DEFAULT_STROKE, size = 96 } = {}) {
  if (!isSketchIconName(name)) return null;
  const width = clampSketchStrokeWidth(strokeWidth);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${sketchShapesMarkup(name)}</svg>`;
}

export function sketchIconDataUrl(name, options) {
  const svg = sketchIconSvg(name, options);
  return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
}

// What the options bar shows and changes for icons (no React, no DOM, no Excalidraw).
import { normalizeHexColor, normalizeStrokeWidth } from "./iconStylePresets.js";
import { captureOriginalImage, readIconStyle, readOriginalArtwork } from "./iconStylePersistence.js";
import { classifySvgText } from "./iconClassifier.js";
import { hasIconLines, isSketchIconData } from "./iconSourceRegistry.js";
import { SKETCH_DEFAULT_STROKE } from "../sketch/sketchIconSvg.js";

/** The black of the shapes, and the color of every line icon as it comes from the library. */
export const ICON_INK = SKETCH_DEFAULT_STROKE;
/** Line widths in the icon's own units (its drawing is 24 wide), so they grow with the icon. */
export const ICON_WIDTHS = Object.freeze([1, 1.5, 2, 3]);

const isNearBlack = (hex) => [1, 3, 5].every((at) => parseInt(hex.slice(at, at + 2), 16) <= 0x30);

const artworkCache = new Map();
/** { canRecolor, ink }: whether the original artwork takes a color, and its own color when it has only one. */
function describeOriginal(element, files) {
  const kept = readOriginalArtwork(element.customData);
  const fileId = kept?.fileId || element.fileId;
  if (artworkCache.has(fileId)) return artworkCache.get(fileId);
  const original = kept || captureOriginalImage({ fileId, file: files[fileId] });
  if (!original) return { canRecolor: false, ink: null }; // not loaded yet, or too large to keep a copy of
  let described = { canRecolor: true, ink: null };
  if (original.format === "svg") {
    const { capabilities, colorMode, colors } = classifySvgText(original.svg);
    const only = colorMode === "monochrome" ? normalizeHexColor(colors[0]) || (colors[0] === "black" ? ICON_INK : null) : null;
    described = { canRecolor: capabilities.monochrome, ink: only && isNearBlack(only) ? ICON_INK : only };
  }
  artworkCache.set(fileId, described);
  return described;
}

/**
 * The bar for these icons. Like for shapes, the first icon's values are shown.
 *   color      - what the icon looks like, or "" while it has several colors of its own
 *   width      - line width, or null when no icon is drawn with lines
 *   canRestore - an icon with colors of its own was recolored: the black swatch would not bring those back
 */
export function iconBarState(elements, files = {}) {
  const icons = elements.map((element) => ({ data: element.customData, style: readIconStyle(element.customData), ...describeOriginal(element, files) }));
  const lead = icons.find((icon) => icon.canRecolor);
  const lined = icons.find((icon) => icon.canRecolor && hasIconLines(icon.data));
  return {
    canRecolor: Boolean(lead),
    color: !lead ? "" : (lead.style.mode === "original" ? lead.ink : lead.style.primaryColor) || "",
    width: lined ? normalizeStrokeWidth(lined.style.strokeWidth) ?? (isSketchIconData(lined.data) ? 2 : 1.5) : null,
    canRestore: icons.some((icon) => icon.style.mode !== "original" && icon.ink !== ICON_INK),
  };
}

/** One color for the whole icon. Its line width stays. */
export function iconColorPatch(color) {
  const primaryColor = normalizeHexColor(color);
  return primaryColor ? { mode: "monochrome", primaryColor, secondaryColor: null } : null;
}

/** A line width for icons drawn with lines, in the color they have; null for all others. */
export function iconWidthPatch(style, customData, width) {
  const strokeWidth = normalizeStrokeWidth(width);
  if (strokeWidth == null || !hasIconLines(customData)) return null;
  return style.mode === "original" ? { mode: "monochrome", primaryColor: ICON_INK, strokeWidth } : { strokeWidth };
}

export const ICON_RESTORE_PATCH = Object.freeze({ mode: "original", primaryColor: null, secondaryColor: null });

// Legacy entry points, kept so existing imports keep working. The regular-expression
// implementation has been replaced: everything now delegates to the structured SVG
// engine in ./styling (XML parse -> sanitise -> normalise -> transform -> serialise).
// New code should use ./styling/iconStyleService.js instead.

import { recolorSvgMonochrome } from "./styling/svgRecolorEngine.js";
import { getIconTargetKind } from "./styling/iconClassifier.js";
import { dataUrlToText, svgToDataUrl } from "./styling/iconStylePersistence.js";

/** Recoloured SVG markup, or null when the input is unsupported / unsafe (original is left to the caller). */
export function recolorSvgMarkup(svg, color) {
  const result = recolorSvgMonochrome(svg, color);
  return result.ok ? result.svg : null;
}

export function recolorSvgDataUrl(dataURL, color) {
  if (typeof dataURL !== "string" || !dataURL.startsWith("data:image/svg+xml")) return null;
  const svg = dataUrlToText(dataURL);
  const recolored = svg ? recolorSvgMarkup(svg, color) : null;
  return recolored ? svgToDataUrl(recolored) : null;
}

/** Capability is decided from the artwork itself (see iconClassifier), not from the library name. */
export function isRecolorableEssentialIcon(element) {
  return getIconTargetKind(element) === "image";
}

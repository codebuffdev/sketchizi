import { recolorSvgMarkup as structuredRecolorSvgMarkup } from "./styling/svgRecolorEngine.js";
import { decodeSvgDataUrl, encodeSvgDataUrl } from "./styling/svgParser.js";
import { isIconImageElement } from "./styling/iconClassifier.js";

export function recolorSvgMarkup(svg, color) {
  return structuredRecolorSvgMarkup(svg, color);
}

export function recolorSvgDataUrl(dataURL, color) {
  const markup = decodeSvgDataUrl(dataURL);
  if (!markup) return null;
  const recolored = structuredRecolorSvgMarkup(markup, color);
  return recolored ? encodeSvgDataUrl(recolored) : null;
}

// Backward-compatible export name; styling is no longer restricted to Eraser.
export function isRecolorableEssentialIcon(element) {
  return isIconImageElement(element);
}

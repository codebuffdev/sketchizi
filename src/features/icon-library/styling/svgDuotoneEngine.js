// Duotone (locked mapping): primary colour -> fill, secondary colour -> stroke.
// `none` and transparency stay exactly as authored, so a fill-only icon simply
// has no stroke to colour and a stroke-only icon has no fill to colour.

import { transformSvgPaint } from "./svgRecolorEngine.js";
import { normalizeHexColor } from "./iconStylePresets.js";
import { svgError } from "./svgParser.js";

export function recolorSvgDuotone(svgText, primaryColor, secondaryColor, options = {}) {
  if (!normalizeHexColor(primaryColor) || !normalizeHexColor(secondaryColor)) {
    return svgError("invalid-color", "Duotone needs a primary and a secondary hex colour");
  }
  return transformSvgPaint(svgText, { fillColor: primaryColor, strokeColor: secondaryColor, strokeWidth: options.strokeWidth ?? null });
}

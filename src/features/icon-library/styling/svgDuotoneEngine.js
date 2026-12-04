import { recolorSvgDuotone } from "./svgRecolorEngine.js";
export function applySvgDuotone(svgMarkup, primaryColor, secondaryColor) {
  return recolorSvgDuotone(svgMarkup, primaryColor, secondaryColor);
}

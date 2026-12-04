import { classifyIcon, getIconCapabilities, isIconImageElement } from "./iconClassifier.js";
import { recolorSvgMonochrome } from "./svgRecolorEngine.js";
import { applySvgDuotone } from "./svgDuotoneEngine.js";
import { decodeSvgDataUrl, encodeSvgDataUrl } from "./svgParser.js";
import { tintTransparentMonochromePng } from "./rasterTintEngine.js";
import { DEFAULT_ICON_STYLE, normalizeIconStyle, ICON_STYLE_PRESETS } from "./iconStylePresets.js";
export { classifyIcon, getIconCapabilities, isIconImageElement, DEFAULT_ICON_STYLE, normalizeIconStyle, ICON_STYLE_PRESETS };
export async function applyStyleToDataURL(dataURL, file, style) {
  const normalized = normalizeIconStyle(style);
  if (normalized.mode === "original") return { ok: true, dataURL };
  const classification = classifyIcon({ type: "image" }, file || { dataURL });
  if (classification.format === "svg") {
    const markup = decodeSvgDataUrl(dataURL);
    if (!markup) return { ok: false, supported: false, reason: "SVG data could not be decoded." };
    const result = normalized.mode === "duotone"
      ? applySvgDuotone(markup, normalized.primaryColor, normalized.secondaryColor)
      : recolorSvgMonochrome(markup, normalized.primaryColor);
    return result.ok ? { ok: true, supported: true, dataURL: encodeSvgDataUrl(result.svg) } : { ok: false, supported: false, reason: result.error };
  }
  if (classification.format === "png" && normalized.mode === "monochrome") return tintTransparentMonochromePng(dataURL, normalized.primaryColor);
  return { ok: false, supported: false, reason: "Recoloring is not supported for this artwork. Original appearance is preserved." };
}
export async function applyToSelection(options) {
  const adapter = await import("./iconCanvasAdapter.js");
  return adapter.applyIconStyleToSelection(options);
}
export async function restoreOriginal(options) {
  const adapter = await import("./iconCanvasAdapter.js");
  return adapter.restoreIconOriginal(options);
}
export const iconStyleService = Object.freeze({
  classify: classifyIcon,
  getCapabilities: getIconCapabilities,
  applyStyle: applyStyleToDataURL,
  applyToSelection,
  restoreOriginal,
});

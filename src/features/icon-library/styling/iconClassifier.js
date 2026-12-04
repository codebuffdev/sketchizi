import { getIconSourceMetadata } from "./iconSourceRegistry.js";
import { decodeSvgDataUrl, parseSvgMarkup } from "./svgParser.js";
import { normalizeSvgPaint } from "./svgNormalizer.js";
const IMAGE_MIME = /^data:image\/(svg\+xml|png|jpeg|webp|gif)/i;
export function isIconImageElement(element) {
  if (element?.type !== "image" || element.isDeleted) return false;
  const data = element.customData || {};
  return Boolean(data.diagramIcon === true || data.iconId || data.iconMetadata || data.awsResourcePart === "icon" || data.kubernetesResourcePart === "icon" || data.networkingResourcePart === "icon");
}
function inspectSvgColorProfile(dataURL) {
  const markup = decodeSvgDataUrl(dataURL);
  if (!markup) return "unknown";
  try {
    const document = parseSvgMarkup(markup), paints = normalizeSvgPaint(document), colors = new Set();
    for (const paint of paints.values()) {
      for (const value of [paint.fill, paint.stroke, paint.color, paint["stop-color"]]) {
        const normalized = String(value || "").trim().toLowerCase();
        if (normalized && normalized !== "none" && normalized !== "transparent" && normalized !== "currentcolor" && !normalized.startsWith("url(")) colors.add(normalized);
      }
    }
    return colors.size === 0 ? "unknown" : colors.size === 1 ? "monochrome" : "multicolor";
  } catch { return "unknown"; }
}
export function classifyIcon(element, file = null) {
  if (element?.type !== "image") return {
    kind: element?.customData?.editableTemplate ? "native-editable" : "native",
    source: getIconSourceMetadata(element).source, format: "native", supportsOpacity: true,
    supportsMonochrome: false, supportsDuotone: false, supported: true,
  };
  const dataURL = file?.dataURL || "", mimeType = String(file?.mimeType || ""), match = dataURL.match(IMAGE_MIME);
  const format = /svg/i.test(mimeType) || match?.[1]?.toLowerCase() === "svg+xml" ? "svg"
    : /png/i.test(mimeType) || match?.[1]?.toLowerCase() === "png" ? "png"
    : /jpe?g/i.test(mimeType) || ["jpeg", "jpg"].includes(match?.[1]?.toLowerCase()) ? "jpeg" : "raster";
  const isSvg = format === "svg", isPng = format === "png";
  const colorProfile = isSvg ? inspectSvgColorProfile(dataURL) : isPng ? "unknown" : "unknown";
  return { kind: "image", source: getIconSourceMetadata(element).source, format, colorProfile, monochrome: colorProfile === "monochrome",
    supportsOpacity: true, supportsMonochrome: isSvg || isPng, supportsDuotone: isSvg, supportsTint: isPng, supported: true };
}
export function getIconCapabilities(element, file) { return classifyIcon(element, file); }

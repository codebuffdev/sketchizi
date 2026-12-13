// Identity / original artwork / appearance live side by side in element.customData:
//   iconMetadata - identity (set at insertion)
//   iconStyle    - active appearance
//   iconOriginal - the IMMUTABLE original artwork, embedded in the element itself
//
// Embedding the original means it travels through every existing pipeline
// (local save, cloud save, collaboration, copy/paste, duplicate) with no second
// persistence mechanism, so Reset never needs the network.

import { DEFAULT_ICON_STYLE, normalizeIconStyle } from "./iconStylePresets.js";
import { RASTER_LIMITS } from "./rasterTintEngine.js";

export const ORIGINAL_SVG_EMBED_LIMIT = 256 * 1024;

export function svgToDataUrl(svg) {
  const bytes = new TextEncoder().encode(svg);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

/** Text of an SVG data URL (base64 or percent-encoded) or null. */
export function dataUrlToText(dataURL) {
  try {
    if (typeof dataURL !== "string" || !dataURL.startsWith("data:")) return null;
    const comma = dataURL.indexOf(",");
    if (comma < 0) return null;
    const meta = dataURL.slice(0, comma);
    const payload = dataURL.slice(comma + 1);
    if (meta.includes(";base64")) {
      const binary = atob(payload);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(payload);
  } catch { return null; }
}

export function readIconStyle(customData) {
  return normalizeIconStyle(customData?.iconStyle);
}

export function readOriginalArtwork(customData) {
  const o = customData?.iconOriginal;
  if (!o || typeof o !== "object") return null;
  if (o.format === "native") return typeof o.strokeColor === "string" || typeof o.backgroundColor === "string" ? o : null;
  if (typeof o.fileId !== "string" || !o.fileId) return null;
  if (o.format === "svg" && typeof o.svg === "string" && o.svg) return o;
  if (o.format === "raster" && typeof o.dataURL === "string" && o.dataURL) return o;
  return null;
}

/** Captures the artwork behind a file so it can be restored later. null when it can't be embedded safely. */
export function captureOriginalImage({ fileId, file, opacity = 100 }) {
  if (!fileId || !file?.dataURL) return null;
  const mimeType = file.mimeType || "";
  const isSvg = mimeType === "image/svg+xml" || file.dataURL.startsWith("data:image/svg+xml");
  if (isSvg) {
    const svg = dataUrlToText(file.dataURL);
    if (!svg || svg.length > ORIGINAL_SVG_EMBED_LIMIT) return null;
    return { schemaVersion: 1, format: "svg", fileId, mimeType: "image/svg+xml", svg, opacity };
  }
  if (file.dataURL.length > RASTER_LIMITS.maxDataUrlLength) return null;
  return { schemaVersion: 1, format: "raster", fileId, mimeType, dataURL: file.dataURL, opacity };
}

export function captureOriginalNative(element) {
  return { schemaVersion: 1, format: "native", strokeColor: element.strokeColor, backgroundColor: element.backgroundColor, opacity: element.opacity ?? 100 };
}

/** BinaryFileData for re-registering an embedded original (no network). */
export function originalToFileData(original, now = Date.now()) {
  if (!original) return null;
  const dataURL = original.format === "svg" ? svgToDataUrl(original.svg) : original.dataURL;
  return { id: original.fileId, dataURL, mimeType: original.mimeType || "image/svg+xml", created: now, lastRetrieved: now };
}

/** New customData with style (and original) set; every other property is preserved. */
export function withStyleData(customData, style, original) {
  const next = { ...(customData || {}), iconStyle: { ...DEFAULT_ICON_STYLE, ...normalizeIconStyle(style) } };
  if (original) next.iconOriginal = original; else delete next.iconOriginal;
  return next;
}

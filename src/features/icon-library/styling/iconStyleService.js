// The single styling API. UI and canvas code call this; they never talk to the
// format engines directly. Format-specific work is delegated to adapters.

import { recolorSvgMonochrome } from "./svgRecolorEngine.js";
import { recolorSvgDuotone } from "./svgDuotoneEngine.js";
import { tintRasterDataUrl, browserRasterIo } from "./rasterTintEngine.js";
import { classifyArtwork } from "./iconClassifier.js";
import { dataUrlToText, svgToDataUrl } from "./iconStylePersistence.js";
import { normalizeIconStyle, withModeDefaults } from "./iconStylePresets.js";
import { contentFileId } from "../../workspace/binaryFileCache.js";

export { normalizeIconStyle, withModeDefaults } from "./iconStylePresets.js";

function artworkSvgText(original) {
  if (typeof original.svg === "string") return original.svg;
  return dataUrlToText(original.dataURL);
}

/**
 * Produces styled artwork from ORIGINAL artwork (never from an already-styled file).
 * artwork: { format: "svg"|"raster", mimeType, svg?, dataURL? }
 * Resolves { ok:true, unchanged?, mimeType, dataURL, content } or { ok:false, code, reason }.
 */
export async function styleArtwork(artwork, rawStyle, io = browserRasterIo) {
  const style = withModeDefaults(normalizeIconStyle(rawStyle));
  if (style.mode === "original") return { ok: true, unchanged: true };
  if (artwork.format === "svg") {
    const text = artworkSvgText(artwork);
    if (!text) return { ok: false, code: "unsupported", reason: "The icon source is unavailable" };
    const options = { strokeWidth: style.strokeWidth ?? null };
    const result = style.mode === "monochrome"
      ? recolorSvgMonochrome(text, style.primaryColor, options)
      : recolorSvgDuotone(text, style.primaryColor, style.secondaryColor, options);
    if (!result.ok) return result;
    return { ok: true, mimeType: "image/svg+xml", dataURL: svgToDataUrl(result.svg), content: result.svg };
  }
  if (style.mode === "duotone") return { ok: false, code: "unsupported", reason: "Duotone isn't available for raster images" };
  const tinted = await tintRasterDataUrl(artwork.dataURL, style.primaryColor, artwork.mimeType, io);
  if (!tinted.ok) return tinted;
  return { ok: true, mimeType: tinted.mimeType, dataURL: tinted.dataURL, content: tinted.dataURL };
}

/** Capabilities of some original artwork: { monochrome, duotone, opacity, reason, format }. */
export async function describeArtwork(artwork, io = browserRasterIo) {
  if (!artwork) return { format: "unknown", capabilities: { original: true, monochrome: false, duotone: false, opacity: true }, reason: "No artwork" };
  if (artwork.format === "svg") return classifyArtwork({ mimeType: "image/svg+xml", svgText: artworkSvgText(artwork) });
  return classifyArtwork({ mimeType: artwork.mimeType, dataURL: artwork.dataURL }, io);
}

async function sha256Hex(text) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return null;
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Content-derived id for styled output. Identical output => identical id (safe to
 * share: files are never mutated). If an id is already taken by DIFFERENT data,
 * a counter is appended so an existing file can never be overwritten.
 */
export async function styledFileId(content, dataURL, existingFiles = {}) {
  const hash = await sha256Hex(content);
  const base = hash ? `icon-style-${hash.slice(0, 40)}` : contentFileId("icon-style", content);
  let id = base;
  let counter = 1;
  while (existingFiles[id] && existingFiles[id].dataURL !== dataURL) { id = `${base}-${counter}`; counter += 1; }
  return id;
}

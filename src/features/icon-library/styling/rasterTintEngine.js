// Conservative, best-effort tinting for TRANSPARENT MONOCHROME raster icons.
// Everything else (JPEG, multicolour or fully opaque images) is preserved.
// This is a tint, not vector recolouring, and is never presented as one.

import { hexToRgb } from "./svgNormalizer.js";
import { normalizeHexColor } from "./iconStylePresets.js";

export const RASTER_LIMITS = Object.freeze({
  maxPixels: 1024 * 1024,
  maxDataUrlLength: 400_000, // original is embedded in customData, so keep it small
  minAlpha: 32,              // pixels below this are anti-alias fringe and ignored
  maxColorDistance: 40,      // RGB distance from the mean colour still counted as "one colour"
});

/** { kind: "monochrome" | "multicolor" | "opaque" | "empty", color?, reason } for RGBA pixels. */
export function analyzeRaster({ data, width, height }) {
  if (!data || !(width > 0) || !(height > 0) || data.length < width * height * 4) {
    return { kind: "empty", reason: "No pixel data" };
  }
  let transparent = 0;
  let sr = 0; let sg = 0; let sb = 0; let count = 0;
  const total = width * height;
  for (let p = 0; p < total; p += 1) {
    const a = data[p * 4 + 3];
    if (a < 250) transparent += 1;
    if (a >= RASTER_LIMITS.minAlpha) { sr += data[p * 4]; sg += data[p * 4 + 1]; sb += data[p * 4 + 2]; count += 1; }
  }
  if (!count) return { kind: "empty", reason: "The image is fully transparent" };
  if (transparent === 0) return { kind: "opaque", reason: "The image has no transparency, so it can't be tinted safely" };
  const mr = sr / count; const mg = sg / count; const mb = sb / count;
  let worst = 0;
  for (let p = 0; p < total; p += 1) {
    if (data[p * 4 + 3] < RASTER_LIMITS.minAlpha) continue;
    const dr = data[p * 4] - mr; const dg = data[p * 4 + 1] - mg; const db = data[p * 4 + 2] - mb;
    worst = Math.max(worst, Math.sqrt(dr * dr + dg * dg + db * db));
  }
  if (worst > RASTER_LIMITS.maxColorDistance) return { kind: "multicolor", reason: "This image uses several colours; tinting would flatten it" };
  return { kind: "monochrome", color: [Math.round(mr), Math.round(mg), Math.round(mb)], reason: "" };
}

/** New RGBA array: every non-transparent pixel takes `hex`; alpha is untouched. */
export function tintPixels({ data, width, height }, hex) {
  const color = normalizeHexColor(hex);
  if (!color) throw new Error("Tint colour must be a hex value");
  const { r, g, b } = hexToRgb(color);
  const out = new Uint8ClampedArray(data.length);
  for (let p = 0; p < width * height; p += 1) {
    const i = p * 4;
    out[i + 3] = data[i + 3];
    if (data[i + 3] === 0) { out[i] = data[i]; out[i + 1] = data[i + 1]; out[i + 2] = data[i + 2]; continue; }
    out[i] = r; out[i + 1] = g; out[i + 2] = b;
  }
  return out;
}

export function rasterKindFromDataUrl(dataURL, mimeType = "") {
  const mime = String(mimeType || "").toLowerCase();
  const head = String(dataURL || "").slice(0, 40).toLowerCase();
  if (mime === "image/png" || head.startsWith("data:image/png")) return "png";
  if (mime === "image/jpeg" || mime === "image/jpg" || head.startsWith("data:image/jpeg") || head.startsWith("data:image/jpg")) return "jpeg";
  if (mime === "image/gif" || head.startsWith("data:image/gif")) return "gif";
  if (mime === "image/webp" || head.startsWith("data:image/webp")) return "webp";
  return null;
}

/** Browser I/O (canvas). Injected in tests. */
export const browserRasterIo = {
  async decode(dataURL) {
    if (typeof document === "undefined" || typeof Image === "undefined") throw new Error("Canvas is unavailable");
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("Image failed to load")); image.src = dataURL; });
    const width = image.naturalWidth; const height = image.naturalHeight;
    if (width * height > RASTER_LIMITS.maxPixels) throw new Error("Image is too large to tint");
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const imageData = ctx.getImageData(0, 0, width, height);
    return { data: imageData.data, width, height };
  },
  async encode({ data, width, height }) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.putImageData(new ImageData(data, width, height), 0, 0);
    return canvas.toDataURL("image/png");
  },
};

/** Classification of a raster data URL; never throws. */
export async function classifyRasterDataUrl(dataURL, mimeType, io = browserRasterIo) {
  const kind = rasterKindFromDataUrl(dataURL, mimeType);
  if (kind === "jpeg") return { format: "jpeg", tintable: false, reason: "JPEG images are kept as-is; only opacity is available" };
  if (kind !== "png") return { format: kind || "unknown", tintable: false, reason: "This image format can't be recoloured; only opacity is available" };
  if (String(dataURL).length > RASTER_LIMITS.maxDataUrlLength) return { format: "png", tintable: false, reason: "This image is too large to tint; only opacity is available" };
  try {
    const pixels = await io.decode(dataURL);
    const analysis = analyzeRaster(pixels);
    if (analysis.kind === "monochrome") return { format: "png", tintable: true, reason: "" };
    return { format: "png", tintable: false, reason: `${analysis.reason}; only opacity is available` };
  } catch {
    return { format: "png", tintable: false, reason: "This image couldn't be analysed; only opacity is available" };
  }
}

/** Tints a transparent monochrome PNG. */
export async function tintRasterDataUrl(dataURL, hex, mimeType, io = browserRasterIo) {
  const info = await classifyRasterDataUrl(dataURL, mimeType, io);
  if (!info.tintable) return { ok: false, code: "unsupported", reason: info.reason };
  try {
    const pixels = await io.decode(dataURL);
    const tinted = tintPixels(pixels, hex);
    const out = await io.encode({ data: tinted, width: pixels.width, height: pixels.height });
    return { ok: true, mimeType: "image/png", dataURL: out };
  } catch {
    return { ok: false, code: "unsupported", reason: "The image couldn't be tinted" };
  }
}

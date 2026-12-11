// Browser-only: turns a picked / dropped / pasted image file into a data: URL small enough to live inside the document.
// Big photos are scaled down and re-encoded (WebP, or JPEG for JPEG sources); small files and GIFs are kept as they are.

import { dataUrlBytes, fitWithin } from "./markdownImages.js";

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,image/avif";
const ACCEPTED = new Set(IMAGE_ACCEPT.split(","));
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const KEEP_AS_IS_BYTES = 350 * 1024;
const GIF_KEEP_BYTES = 1536 * 1024;
const TARGET_BYTES = 900 * 1024;
const MAX_EDGE = 1600;
const MIN_EDGE = 640;

export const isImageFile = (file) => Boolean(file) && typeof file.type === "string" && file.type.startsWith("image/");

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Could not read that file."));
  reader.readAsDataURL(file);
});
const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("That image could not be opened."));
  img.src = src;
});

/** Resolves { src, alt }. Rejects with an Error whose message is safe to show the person. */
export async function fileToImage(file) {
  if (!ACCEPTED.has(file.type)) throw new Error("Use a PNG, JPEG, GIF, WebP or AVIF image.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("That image is over 25 MB.");
  const original = await readAsDataUrl(file);
  if (file.type === "image/gif" && file.size <= GIF_KEEP_BYTES) return { src: original, alt: "" };
  const img = await loadImage(original);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (file.size <= KEEP_AS_IS_BYTES && Math.max(width, height) <= MAX_EDGE) return { src: original, alt: "" };

  const mime = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  let edge = MAX_EDGE;
  let quality = 0.86;
  let out = original;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const size = fitWithin(width, height, edge);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (mime === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size.width, size.height); }
    ctx.drawImage(img, 0, 0, size.width, size.height);
    out = canvas.toDataURL(mime, quality);
    // Browsers without WebP encoding fall back to PNG silently; PNG is still a valid, allowed image type.
    if (dataUrlBytes(out) <= TARGET_BYTES || edge <= MIN_EDGE) break;
    edge = Math.max(MIN_EDGE, Math.round(edge * 0.8));
    quality = Math.max(0.7, quality - 0.04);
  }
  // Re-encoding can make an already-small file bigger; keep whichever is smaller.
  if (dataUrlBytes(out) >= dataUrlBytes(original) && dataUrlBytes(original) <= TARGET_BYTES) return { src: original, alt: "" };
  return { src: out, alt: "" };
}

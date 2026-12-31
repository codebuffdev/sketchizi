import { decodedDataUrlBytes } from "../workspace/cloudPayloadPolicy.js";

const SMALL_ENOUGH = 60 * 1024;
const picturesOf = (elements, files) => [...new Set(elements.map((element) => element.type === "image" && element.fileId).filter(Boolean))].map((id) => files?.[id]).filter((file) => file?.dataURL);

/** The images worth making smaller, each to under half its bytes. A GIF would lose its movement, and an SVG its sharpness. */
export function shrinkTargets(elements, files) {
  return picturesOf(elements, files).map((file) => ({ id: file.id, decodedBytes: decodedDataUrlBytes(file.dataURL), mimeType: file.mimeType || "" }))
    .filter(({ decodedBytes, mimeType }) => decodedBytes > SMALL_ENOUGH * 1.5 && !/gif|svg/.test(mimeType))
    .map((target) => ({ ...target, targetBlobBytes: Math.max(SMALL_ENOUGH, Math.round(target.decodedBytes * 0.45)) }));
}

/** Bytes a drawing takes in the saved file. */
export function drawingSize(elements, files) {
  const pictures = picturesOf(elements, files).reduce((sum, file) => sum + file.dataURL.length, 0);
  return { pictures, total: pictures + new Blob([JSON.stringify(elements)]).size, canShrink: shrinkTargets(elements, files).length > 0 };
}

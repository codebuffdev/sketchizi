// A picture of a drawing that fits an upload limit. No browser parts here, so it runs in Node tests.

const MAX_SIDE = 16383; // the most a WebP file and a browser canvas can hold
const MAX_AREA = 16384 * 16384;

/** The size a picture can be drawn at: what was asked for, or less when the browser cannot hold that many pixels. */
export const drawableScale = ({ width, height }, scale) => Math.min(scale, MAX_SIDE / Math.max(1, width, height), Math.sqrt(MAX_AREA / Math.max(1, width * height)));

/**
 * `encode(scale, type)` gives a Blob. PNG when it fits; else WebP without loss, the same pixels in about half the bytes;
 * else drawn smaller, but never below its real size, where words get hard to read. The result can still be over the
 * limit: the caller asks what to do then. Returns `{ blob, scale }` or null.
 */
export async function fitPicture(encode, { scale = 2, limit = Infinity, minScale = 1 } = {}) {
  let best = null;
  const attempt = async (at, type) => {
    const blob = await encode(at, type);
    if (blob && (!best || blob.size < best.blob.size)) best = { blob, scale: at };
    return Boolean(best) && best.blob.size <= limit;
  };
  if (await attempt(scale, "image/png") || !best) return best;
  if (await attempt(scale, "image/webp")) return best; // a browser without WebP answers with a PNG again
  const type = best.blob.type || "image/png";
  for (let round = 0; round < 4 && best.scale > minScale; round += 1) {
    const next = Math.max(minScale, best.scale * Math.min(0.9, Math.sqrt(limit / best.blob.size) * 0.95));
    const before = best;
    if (await attempt(next, type)) return best;
    if (best === before) break;
  }
  return best;
}

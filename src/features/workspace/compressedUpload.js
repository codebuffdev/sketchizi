// Drawings are JSON, which shrinks to a fraction: large ones are uploaded compressed.
// The header is Sketchizi's own because hosts on the way may act on a standard Content-Encoding.
const WORTH_COMPRESSING = 16 * 1024;
let refused = false;

/** `text` as gzip bytes, or null when it is short or the browser cannot do it. */
export async function compressBody(text) {
  if (typeof text !== "string" || text.length < WORTH_COMPRESSING || typeof CompressionStream !== "function") return null;
  try {
    return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  } catch { return null; }
}

export const compressedUploads = Object.freeze({
  headers: Object.freeze({ "x-sketchizi-encoding": "gzip" }),
  /** Never to a person's own sidecar: it may be older, and its CORS list blocks a header it does not know. */
  allowedFor: (target) => !refused && !(target?.kind === "custom" && target.url),
  /** The same request went through uncompressed: this server is older. */
  refused() { refused = true; },
  resetForTests() { refused = false; },
});

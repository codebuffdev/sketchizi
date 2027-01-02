// A drawing carried inside a PNG, in a private chunk that every picture viewer skips. The map picture of a divided canvas
// carries it into the Notion page, so the page can be opened as one canvas again. Runs in browsers and in Node.

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CHUNK = "skDr"; // ancillary, private, safe to copy
const MAX_TEXT_BYTES = 80 * 1024 * 1024; // what came from a page is not trusted to stay small when unpacked

let crcTable = null;
function crc32(bytes) {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** `[{ type, start, end, data }]`, or null when this is no whole PNG. */
function chunksOf(bytes) {
  if (bytes.length < 20 || SIGNATURE.some((value, i) => bytes[i] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks = [];
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at);
    const end = at + 12 + length;
    if (end > bytes.length) return null;
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    chunks.push({ type, start: at, end, data: bytes.subarray(at + 8, end - 4) });
    if (type === "IEND") return chunks;
    at = end;
  }
  return null;
}

async function through(bytes, transform, limit = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) { await reader.cancel().catch(() => {}); throw new Error("The drawing in this picture is too large."); }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

export const packDrawing = (text) => through(new TextEncoder().encode(text), new CompressionStream("gzip"));

/** The PNG with the packed drawing in it. */
export function addDrawing(png, packed) {
  const chunks = chunksOf(png);
  if (!chunks) throw new Error("Not a PNG picture.");
  const end = chunks[chunks.length - 1].start;
  const chunk = new Uint8Array(12 + packed.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, packed.length);
  for (let i = 0; i < 4; i += 1) chunk[4 + i] = CHUNK.charCodeAt(i);
  chunk.set(packed, 8);
  view.setUint32(8 + packed.length, crc32(chunk.subarray(4, 8 + packed.length)));
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, end), 0);
  out.set(chunk, end);
  out.set(png.subarray(end), end + chunk.length);
  return out;
}

/** The text of the drawing in a PNG, or "" when it carries none. Throws when what it carries is damaged. */
export async function readDrawing(png) {
  const found = chunksOf(png)?.find((chunk) => chunk.type === CHUNK);
  if (!found) return "";
  return new TextDecoder().decode(await through(found.data, new DecompressionStream("gzip"), MAX_TEXT_BYTES));
}

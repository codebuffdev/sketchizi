import assert from "node:assert/strict";
import test from "node:test";
import { addDrawing, packDrawing, readDrawing } from "../src/features/notion/pngDrawing.js";

// A real 1 × 1 picture.
const PNG = new Uint8Array(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));

test("a drawing comes back from the picture exactly as it went in, and the picture keeps its own parts", async () => {
  const text = JSON.stringify({ words: "नमस्ते → 図 😀", many: Array.from({ length: 5000 }, (_, i) => i) });
  const packed = await packDrawing(text);
  assert.ok(packed.length < text.length / 2);
  const picture = addDrawing(PNG, packed);
  assert.equal(await readDrawing(picture), text);
  assert.deepEqual(picture.subarray(0, PNG.length - 12), PNG.subarray(0, PNG.length - 12));
  assert.deepEqual(picture.subarray(-12), PNG.subarray(-12));
});

test("the chunk has the checksum PNG readers ask for", async () => {
  const { crc32 } = await import("node:zlib");
  if (!crc32) return;
  const packed = await packDrawing("x");
  const picture = addDrawing(PNG, packed);
  const at = PNG.length - 12;
  const view = new DataView(picture.buffer);
  assert.equal(view.getUint32(at), packed.length);
  assert.equal(view.getUint32(at + 8 + packed.length), crc32(picture.subarray(at + 4, at + 8 + packed.length)));
});

test("a picture without a drawing, a cut-off one or another file gives nothing; a damaged drawing is an error", async () => {
  assert.equal(await readDrawing(PNG), "");
  assert.equal(await readDrawing(new Uint8Array([1, 2, 3])), "");
  const picture = addDrawing(PNG, await packDrawing("hello"));
  assert.equal(await readDrawing(picture.subarray(0, picture.length - 20)), "");
  assert.throws(() => addDrawing(new Uint8Array(40), new Uint8Array(3)));
  await assert.rejects(readDrawing(addDrawing(PNG, new Uint8Array([9, 9, 9, 9]))));
});

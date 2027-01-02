import assert from "node:assert/strict";
import test from "node:test";
import { drawableScale, fitPicture } from "../src/features/links/fitPicture.js";

const MB = 1024 * 1024;
/** A browser whose files grow with the number of pixels; `webp` is the share of the PNG's size, 0 when it cannot write WebP. */
const browser = (pngAt2, webp = 0.5) => {
  const calls = [];
  return { calls, encode: async (scale, type) => {
    calls.push([scale, type]);
    const lossless = type === "image/webp" && webp > 0;
    return { type: lossless ? type : "image/png", size: pngAt2 * (scale / 2) ** 2 * (lossless ? webp : 1) };
  } };
};

test("a picture that fits stays the PNG it was", async () => {
  const { encode, calls } = browser(4 * MB);
  const { blob, scale } = await fitPicture(encode, { limit: 5 * MB });
  assert.deepEqual([blob.type, scale, calls.length], ["image/png", 2, 1]);
});

test("a 6.9 MB picture is packed without loss and keeps its size", async () => {
  const { blob, scale } = await fitPicture(browser(6.9 * MB).encode, { limit: 5 * MB });
  assert.deepEqual([blob.type, scale], ["image/webp", 2]);
  assert.ok(blob.size <= 5 * MB);
});

test("a bigger one is drawn smaller, no more than needed and never below its real size", async () => {
  const { blob, scale } = await fitPicture(browser(18 * MB).encode, { limit: 5 * MB });
  assert.ok(blob.size <= 5 * MB && scale > 1.3 && scale < 1.5, `${scale}`);
  const old = await fitPicture(browser(9 * MB, 0).encode, { limit: 5 * MB });
  assert.ok(old.blob.type === "image/png" && old.blob.size <= 5 * MB && old.scale > 1.3, "a browser without WebP");
  const huge = await fitPicture(browser(90 * MB).encode, { limit: 5 * MB });
  assert.ok(huge.scale === 1 && huge.blob.size > 5 * MB, "still too large: the dialog asks");
});

test("a browser that cannot draw it gives nothing, and a very large canvas is drawn as large as the browser can", async () => {
  assert.equal(await fitPicture(async () => null, { limit: 5 }), null);
  assert.equal(drawableScale({ width: 3000, height: 2000 }, 2), 2);
  assert.ok(20000 * drawableScale({ width: 20000, height: 900 }, 2) <= 16384);
});

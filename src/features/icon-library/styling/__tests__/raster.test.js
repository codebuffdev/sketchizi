import test from "node:test";
import assert from "node:assert/strict";
import { analyzeRaster, tintPixels, tintRasterDataUrl, classifyRasterDataUrl, rasterKindFromDataUrl } from "../rasterTintEngine.js";

const px = (list) => ({ width: list.length, height: 1, data: Uint8ClampedArray.from(list.flat()) });
const BLACK_ON_TRANSPARENT = px([[0, 0, 0, 255], [0, 0, 0, 0], [0, 0, 0, 128], [10, 10, 10, 255]]);
const WHITE_ON_TRANSPARENT = px([[255, 255, 255, 255], [255, 255, 255, 0], [250, 250, 250, 200]]);
const MULTICOLOR = px([[255, 0, 0, 255], [0, 0, 255, 255], [0, 0, 0, 0]]);
const OPAQUE = px([[0, 0, 0, 255], [0, 0, 0, 255]]);
const ioFor = (pixels) => ({ decode: async () => pixels, encode: async ({ data }) => `data:image/png;base64,TINTED-${Array.from(data).join(",")}` });
const PNG = "data:image/png;base64,AAAA";

test("analyse: transparent monochrome (black or white) is tintable", () => {
  assert.equal(analyzeRaster(BLACK_ON_TRANSPARENT).kind, "monochrome");
  assert.equal(analyzeRaster(WHITE_ON_TRANSPARENT).kind, "monochrome");
});

test("analyse: multicolour, opaque and empty images are not tintable", () => {
  assert.equal(analyzeRaster(MULTICOLOR).kind, "multicolor");
  assert.equal(analyzeRaster(OPAQUE).kind, "opaque");
  assert.equal(analyzeRaster(px([[0, 0, 0, 0]])).kind, "empty");
  assert.equal(analyzeRaster({ data: new Uint8ClampedArray(2), width: 5, height: 5 }).kind, "empty");
});

test("tinting keeps alpha exactly and never touches fully transparent pixels", () => {
  const out = tintPixels(BLACK_ON_TRANSPARENT, "#ff8000");
  assert.deepEqual(Array.from(out), [255, 128, 0, 255, 0, 0, 0, 0, 255, 128, 0, 128, 255, 128, 0, 255]);
  assert.throws(() => tintPixels(BLACK_ON_TRANSPARENT, "orange"));
});

test("PNG that is transparent monochrome tints; result is a PNG data URL", async () => {
  const r = await tintRasterDataUrl(PNG, "#059669", "image/png", ioFor(BLACK_ON_TRANSPARENT));
  assert.equal(r.ok, true);
  assert.equal(r.mimeType, "image/png");
  assert.ok(r.dataURL.startsWith("data:image/png"));
});

test("multicolour PNG is preserved (unsupported result, explanation provided)", async () => {
  const r = await tintRasterDataUrl(PNG, "#059669", "image/png", ioFor(MULTICOLOR));
  assert.equal(r.ok, false);
  assert.match(r.reason, /several colours/);
});

test("JPEG is never decoded or tinted", async () => {
  let called = false;
  const io = { decode: async () => { called = true; return OPAQUE; }, encode: async () => "" };
  const r = await tintRasterDataUrl("data:image/jpeg;base64,AAAA", "#059669", "image/jpeg", io);
  assert.equal(r.ok, false);
  assert.equal(called, false);
  assert.equal((await classifyRasterDataUrl("data:image/jpeg;base64,AA", "image/jpeg", io)).format, "jpeg");
});

test("oversized or undecodable rasters degrade to opacity-only with a reason", async () => {
  const huge = `data:image/png;base64,${"A".repeat(500_000)}`;
  assert.equal((await classifyRasterDataUrl(huge, "image/png", ioFor(BLACK_ON_TRANSPARENT))).tintable, false);
  const broken = { decode: async () => { throw new Error("nope"); }, encode: async () => "" };
  assert.equal((await classifyRasterDataUrl(PNG, "image/png", broken)).tintable, false);
});

test("format detection from mime or data URL", () => {
  assert.equal(rasterKindFromDataUrl("data:image/png;base64,A"), "png");
  assert.equal(rasterKindFromDataUrl("x", "image/jpeg"), "jpeg");
  assert.equal(rasterKindFromDataUrl("data:text/plain,hi"), null);
});

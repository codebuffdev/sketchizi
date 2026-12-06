import test from "node:test";
import assert from "node:assert/strict";
import {
  SNAP_THRESHOLD_PX, TOOLBAR_GAP_PX, TOOLBAR_FLIP_CLEARANCE_PX, STICKY_COLOR_IDS, getSpatialVariant, isSpatialTextElement,
  normalizeMarkdownVariantData, normalizeStickyColor, stickyPalette, clampCodeFontSize, clampSpatialFontSize, normalizeMarkdownTint,
  normalizeSpatialFont, normalizeSpatialAlign, elementSceneRect,
} from "../src/features/canvas/spatialText/spatialTextModel.js";
import { bringToFront, cloneForDuplicate, markDeleted, newElementId } from "../src/features/canvas/spatialText/elementOps.js";

const img = (customData, extra = {}) => ({ id: "i1", type: "image", x: 0, y: 0, width: 100, height: 50, customData, ...extra });

test("spec constants: 6px snap, 14px toolbar gap, 90px flip clearance", () => {
  assert.equal(SNAP_THRESHOLD_PX, 6);
  assert.equal(TOOLBAR_GAP_PX, 14);
  assert.equal(TOOLBAR_FLIP_CLEARANCE_PX, 90);
});

test("getSpatialVariant maps Excalidraw elements to the four variants", () => {
  assert.equal(getSpatialVariant({ id: "t", type: "text", containerId: null }), "text");
  assert.equal(getSpatialVariant(img({ markdownBox: { source: "# hi" } })), "markdown");
  assert.equal(getSpatialVariant(img({ markdownBox: { source: "x", variant: "sticky" } })), "sticky");
  assert.equal(getSpatialVariant(img({ codeBlock: { code: "let a" } })), "code");
});

test("shape-bound text, plain images, deleted elements and arrows are not spatial variants", () => {
  assert.equal(getSpatialVariant({ type: "text", containerId: "rect1" }), null);
  assert.equal(getSpatialVariant(img({ iconId: "x" })), null);
  assert.equal(getSpatialVariant(img({ codeBlock: { code: "x" } }, { isDeleted: true })), null);
  assert.equal(getSpatialVariant({ type: "arrow" }), null);
  assert.equal(getSpatialVariant(null), null);
  assert.equal(isSpatialTextElement({ type: "rectangle" }), false);
});

test("legacy markdown data (no variant key) still reads as a plain markdown card with safe defaults", () => {
  const d = normalizeMarkdownVariantData({});
  assert.equal(d.variant, "markdown");
  assert.equal(d.fontFamily, "sans");
  assert.equal(d.fontSize, 15);
  assert.equal(d.textAlign, "left");
  assert.equal(d.surfaceTint, "none");
  assert.equal(d.stickyColor, undefined);
});

test("sticky data defaults to amber/17px and rejects unknown values", () => {
  const d = normalizeMarkdownVariantData({ variant: "sticky", stickyColor: "purple", fontFamily: "comic", textAlign: "justify", fontSize: 9999 });
  assert.equal(d.variant, "sticky");
  assert.equal(d.stickyColor, "amber");
  assert.equal(d.fontFamily, "sans");
  assert.equal(d.textAlign, "left");
  assert.equal(d.fontSize, 40);
});

test("sticky offers exactly amber, emerald, sky, slate (no purple) with theme-aware palettes", () => {
  assert.deepEqual([...STICKY_COLOR_IDS], ["amber", "emerald", "sky", "slate"]);
  assert.equal(normalizeStickyColor("sky"), "sky");
  assert.notEqual(stickyPalette("amber", "light").fill, stickyPalette("amber", "dark").fill);
  assert.equal(stickyPalette("nope").id, "amber");
});

test("clamps keep fonts in a usable range", () => {
  assert.equal(clampCodeFontSize(2), 10);
  assert.equal(clampCodeFontSize(99), 28);
  assert.equal(clampCodeFontSize("abc"), 14);
  assert.equal(clampSpatialFontSize(NaN, 17), 17);
  assert.equal(normalizeMarkdownTint("magenta"), "none");
  assert.equal(normalizeSpatialFont("mono"), "mono");
  assert.equal(normalizeSpatialAlign("right"), "right");
});

test("elementSceneRect tolerates missing and negative sizes", () => {
  assert.deepEqual(elementSceneRect({ x: 1, y: 2, width: -5, height: undefined }), { x: 1, y: 2, width: 5, height: 0 });
});

test("duplicate: new id, offset, independent customData, relationships dropped", () => {
  const original = img({ markdownBox: { source: "a", variant: "sticky", stickyColor: "sky" } }, { id: "orig", groupIds: ["g"], frameId: "f", boundElements: [{ id: "a", type: "arrow" }], version: 7 });
  const copy = cloneForDuplicate(original, { offset: 24 });
  assert.notEqual(copy.id, "orig");
  assert.equal(copy.x, 24);
  assert.equal(copy.y, 24);
  assert.deepEqual(copy.groupIds, []);
  assert.equal(copy.frameId, null);
  assert.equal(copy.boundElements, null);
  assert.equal(copy.version, 1);
  assert.equal(copy.customData.markdownBox.stickyColor, "sky");
  copy.customData.markdownBox.source = "changed";
  assert.equal(original.customData.markdownBox.source, "a", "content is independent");
  assert.notEqual(newElementId(), newElementId());
});

test("bring to front moves only the target to the end and bumps its version", () => {
  const list = [{ id: "a", version: 1 }, { id: "b", version: 1 }, { id: "c", version: 1 }];
  const r = bringToFront(list, "a");
  assert.equal(r.changed, true);
  assert.deepEqual(r.elements.map((e) => e.id), ["b", "c", "a"]);
  assert.equal(r.elements[2].version, 2);
  assert.equal(bringToFront(list, "c").changed, false);
  assert.equal(bringToFront(list, "zzz").changed, false);
});

test("markDeleted flags and bumps version without mutating the input", () => {
  const e = { id: "a", version: 3, isDeleted: false };
  const d = markDeleted(e);
  assert.equal(d.isDeleted, true);
  assert.equal(d.version, 4);
  assert.equal(e.isDeleted, false);
});

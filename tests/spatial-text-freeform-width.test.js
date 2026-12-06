import test from "node:test";
import assert from "node:assert/strict";
import { hitSideHandle, isFreeformText, naturalWidthPatch, sizingModeOf } from "../src/features/canvas/spatialText/freeformTextWidth.js";

const text = (o = {}) => ({ id: "t", type: "text", x: 100, y: 100, width: 200, height: 60, fontSize: 20, fontFamily: 1, lineHeight: 1.25, text: "wrapped\ntext", originalText: "wrapped text", autoResize: false, ...o });
const measure = ({ text: t, fontSize }) => ({ width: String(t).length * fontSize * 0.5, height: String(t).split("\n").length * fontSize * 1.25 });

test("sizing mode mirrors autoResize", () => {
  assert.equal(sizingModeOf(text()), "fixed-width");
  assert.equal(sizingModeOf(text({ autoResize: true })), "auto-width");
  assert.equal(sizingModeOf({ type: "text" }), "auto-width");
});

test("only free-standing text qualifies (not shape-bound, not deleted, not shapes)", () => {
  assert.equal(isFreeformText(text()), true);
  assert.equal(isFreeformText(text({ containerId: "r" })), false);
  assert.equal(isFreeformText(text({ isDeleted: true })), false);
  assert.equal(isFreeformText({ type: "rectangle" }), false);
});

test("hit-testing finds the left/right side handle in screen-space tolerance", () => {
  const el = text();
  assert.equal(hitSideHandle(el, { x: 100, y: 130 }), "left");
  assert.equal(hitSideHandle(el, { x: 306, y: 130 }), "right");
  assert.equal(hitSideHandle(el, { x: 200, y: 130 }), null, "middle of the text is not a handle");
  assert.equal(hitSideHandle(el, { x: 100, y: 400 }), null, "far above/below");
  // zoomed in 4x: 10 screen px = 2.5 scene px
  assert.equal(hitSideHandle(el, { x: 106, y: 130 }, 4), null);
  assert.equal(hitSideHandle(el, { x: 101, y: 130 }, 4), "left");
  assert.equal(hitSideHandle(text({ angle: 1 }), { x: 100, y: 130 }), null);
  assert.equal(hitSideHandle(text({ containerId: "r" }), { x: 100, y: 130 }), null);
});

test("double-click reset restores auto-width using the unwrapped text and keeps font size", () => {
  const patch = naturalWidthPatch(text(), "right", measure);
  assert.equal(patch.autoResize, true);
  assert.equal(patch.text, "wrapped text");
  assert.equal(patch.width, Math.ceil("wrapped text".length * 20 * 0.5));
  assert.equal(patch.fontSize, undefined, "font size is not touched");
  assert.equal(patch.height, 25);
});

test("left handle keeps the left edge; right-aligned text keeps its right edge", () => {
  const left = naturalWidthPatch(text(), "left", measure);
  assert.equal(left.x, 100);
  const right = naturalWidthPatch(text({ textAlign: "right" }), "right", measure);
  assert.equal(right.x + right.width, 300);
});

test("natural width is never zero or negative", () => {
  assert.ok(naturalWidthPatch(text({ text: "", originalText: "" }), "left", () => ({ width: 0, height: 0 })).width >= 1);
});

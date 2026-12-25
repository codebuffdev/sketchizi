import test from "node:test";
import assert from "node:assert/strict";
import { hasSlideSteps, slideParts } from "../src/features/frames/slideParts.js";

const el = (id, type = "rectangle", extra = {}) => ({ id, type, groupIds: [], ...extra });
const arrow = (id, from, to) => el(id, "arrow", { startBinding: from && { elementId: from }, endBinding: to && { elementId: to } });

test("the parts of a slide come in the order they were drawn; a text comes with its shape and a group is one part", () => {
  assert.deepEqual(slideParts([el("a"), el("t", "text", { containerId: "a" }), el("b", "ellipse", { groupIds: ["in", "g"] }), el("d"), el("c", "text", { groupIds: ["g"] })]), [["a", "t"], ["b", "c"], ["d"]]);
  assert.deepEqual(slideParts([el("t", "text", { containerId: "gone" })]), [["t"]]);
  assert.deepEqual(slideParts([]), []);
});

test("an arrow comes with the later of its two ends, with its label, and alone when it holds on to nothing", () => {
  assert.deepEqual(slideParts([el("a"), arrow("x", "a", "b"), el("b"), el("c"), arrow("y", "c", null), arrow("z", null, null), el("l", "text", { containerId: "x" })]), [["a"], ["b", "x", "l"], ["c", "y"], ["z"]]);
  // Also when it is held by the text inside a shape or by something in a group.
  assert.deepEqual(slideParts([arrow("x", "t", "b"), el("a"), el("t", "text", { containerId: "a" }), el("b", "ellipse", { groupIds: ["g"] })]), [["a", "t"], ["b", "x"]]);
});

test("handwriting is one part, not one per stroke", () => {
  const pen = (id) => el(id, "freedraw");
  assert.deepEqual(slideParts([pen("1"), pen("2"), el("a"), pen("3")]), [["1", "2"], ["a"], ["3"]]);
});

test("only a frame that asks for it is shown step by step", () => {
  assert.equal(hasSlideSteps({ customData: { slideSteps: true } }), true);
  assert.equal(hasSlideSteps({ customData: { slideSteps: false } }), false);
  assert.equal(hasSlideSteps(undefined), false);
});

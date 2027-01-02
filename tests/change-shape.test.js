import test from "node:test";
import assert from "node:assert/strict";
import { changeShapes, shapeKindOf } from "../src/features/canvas/changeShape.js";

const box = (id, extra = {}) => ({ id, type: "rectangle", x: 0, y: 0, width: 160, height: 60, angle: 0, roundness: null, version: 3, boundElements: [], ...extra });
const tools = { measure: ({ text }) => ({ width: text.length * 10, height: 25 }), wrap: ({ text }) => text };
const change = (elements, kind, ids = elements.map((e) => e.id)) => changeShapes(elements, new Set(ids), kind, tools);

test("only boxes, circles and diamonds have a kind to change", () => {
  assert.equal(shapeKindOf(box("a")), "rectangle");
  assert.equal(shapeKindOf(box("a", { roundness: { type: 3 } })), "rounded-rectangle");
  assert.equal(shapeKindOf(box("a", { type: "arrow" })), null);
  assert.equal(shapeKindOf(box("a", { customData: { isNote: true } })), null);
});

test("the element stays itself, the words get the room they need, and the way back gives the old size", () => {
  const words = { id: "t", type: "text", containerId: "a", text: "Load balance", originalText: "Load balance", fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "center", x: 15, y: 17, width: 126, height: 25, version: 1 };
  const start = [box("a", { boundElements: [{ id: "t", type: "text" }] }), words, box("b")];
  const round = change(start, "ellipse", ["a", "t"]);
  assert.equal(round[0].type, "ellipse");
  assert.equal(round[0].id, "a");
  assert.ok(round[0].version > 3 && round[0].width > 160);
  assert.equal(round[2], start[2], "what was not chosen is untouched");
  const back = change(round, "rectangle", ["a"]);
  assert.deepEqual([back[0].type, back[0].width, back[0].height], ["rectangle", 160, 60]);
});

test("the same kind again changes nothing, so there is nothing to undo", () => {
  assert.equal(change([box("a")], "rectangle"), null);
  assert.deepEqual(change([box("a")], "rounded-rectangle")[0].roundness, { type: 3 });
  assert.equal(change([box("a", { type: "ellipse" })], "diamond")[0].roundness, null);
});

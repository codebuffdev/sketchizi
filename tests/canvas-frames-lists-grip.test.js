import test from "node:test";
import assert from "node:assert/strict";
import { frameOfArrow } from "../src/features/canvas/arrowFrame.js";
import { applyReconcile, createConnectorMemory, reconcileConnectors } from "../src/features/canvas/connectorBinding.js";
import { emptyShapeAt, fillsView, holdsOthers } from "../src/features/canvas/emptyShapeGrip.js";
import { getMarkdownListEdit } from "../src/features/canvas/markdownListShortcuts.js";

const base = { version: 1, angle: 0, isDeleted: false, groupIds: [], boundElements: [], backgroundColor: "transparent", frameId: null };
const shape = (id, x, y, width, height, extra = {}) => ({ ...base, id, type: "rectangle", x, y, width, height, ...extra });

test("an arrow that leaves its frame is no part of it; inside, between two of its boxes, it is", () => {
  const frame = shape("f", 0, 0, 300, 200, { type: "frame" }), byId = new Map([["f", frame]]);
  const inside = [{ x: 50, y: 50 }, { x: 250, y: 50 }], out = [{ x: 50, y: 50 }, { x: 500, y: 50 }], a = { frameId: "f" }, b = { frameId: "f" };
  assert.equal(frameOfArrow({ frameId: "f" }, out, [a, null], byId), null);
  assert.equal(frameOfArrow({ frameId: "f" }, inside, [a, b], byId), undefined, "stays");
  assert.equal(frameOfArrow({ frameId: null }, inside, [a, b], byId), "f");
  assert.equal(frameOfArrow({ frameId: null }, inside, [a, { frameId: null }], byId), undefined);
  assert.equal(frameOfArrow({ frameId: null }, out, [a, b], byId), undefined, "its bends lead outside");
  assert.equal(frameOfArrow({ frameId: "gone" }, out, [a, b], byId), undefined);
});

test("the words of an arrow leave the frame with it, and a second look changes nothing", () => {
  const memory = createConnectorMemory();
  const scene = [
    shape("f", 0, 0, 300, 200, { type: "frame" }), shape("a", 20, 20, 100, 60, { frameId: "f" }), shape("b", 500, 20, 100, 60),
    { ...base, id: "x", type: "arrow", x: 120, y: 50, width: 380, height: 0, points: [[0, 0], [380, 0]], frameId: "f", startBinding: null, endBinding: null, boundElements: [{ type: "text", id: "t" }],
      customData: { connectorBinding: { start: { elementId: "a", side: "right", normalizedOffset: { x: 1, y: 0.5 } }, end: { elementId: "b", side: "left", normalizedOffset: { x: 0, y: 0.5 } } } } },
    { ...base, id: "t", type: "text", x: 300, y: 40, width: 20, height: 20, text: "hi", containerId: "x", frameId: "f" },
  ];
  const next = applyReconcile(scene, reconcileConnectors(scene, { memory }));
  assert.deepEqual(next.map((el) => el.frameId), [null, "f", null, null, null]);
  assert.equal(reconcileConnectors(next, { memory }).patches.size, 0);
});

test("an empty shape is taken by its inside, unless it holds others, is locked or covers the view", () => {
  const small = shape("s", 100, 100, 100, 60), big = shape("b", 0, 0, 500, 400), yes = () => true;
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 700, zoom: { value: 1 } };
  assert.equal(emptyShapeAt(150, 130, [small], view, yes).id, "s");
  assert.equal(emptyShapeAt(300, 300, [small], view, yes), null);
  assert.equal(emptyShapeAt(150, 130, [small], view, () => false), null, "corner of a diamond");
  assert.equal(emptyShapeAt(150, 130, [{ ...small, locked: true }], view, yes), null);
  assert.equal(emptyShapeAt(400, 300, [big, small], view, yes), null, "a box around others stays open");
  assert.equal(holdsOthers(big, [big, { ...small, type: "arrow" }]), false, "an arrow only passes through");
  assert.equal(holdsOthers(big, [big, { ...small, containerId: "b", type: "text" }]), false);
  assert.equal(fillsView(big, { ...view, width: 300, height: 200, scrollX: -50, scrollY: -50 }), true);
  assert.equal(emptyShapeAt(400, 300, [big], { ...view, width: 300, height: 200, scrollX: -50, scrollY: -50 }, yes), null);
});

test("a marker typed on a line that has one already is not doubled", () => {
  const typed = (value) => { const edit = getMarkdownListEdit({ value, selectionStart: value.length, selectionEnd: value.length, key: " " }); return edit && value.slice(0, edit.start) + edit.text + value.slice(edit.end); };
  assert.equal(typed("● pay\n● -"), "● pay\n● ");
  assert.equal(typed("● pay\n● []"), "● pay\n☐ ");
  assert.equal(typed("☐ pay\n☐ [x]"), "☐ pay\n☐ ");
  assert.equal(typed("1․ pay\n2․ 2."), "1․ pay\n2․ ");
  assert.equal(typed("1․ pay\n2․ -"), "1․ pay\n● ");
  assert.equal(typed("1․ pay\n2․ 5."), null, "a number that is meant");
  assert.equal(typed("● 5."), null);
  assert.equal(typed("● a -"), null);
});

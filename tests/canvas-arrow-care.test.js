import test from "node:test";
import assert from "node:assert/strict";
import { labelSpot } from "../src/features/canvas/arrowLabelSpot.js";
import { curveBend, getAbsolutePoints } from "../src/features/canvas/arrowRouting.js";
import { applyReconcile, createConnectorMemory, getBindingChanges, isConnectableShape, readConnectorBindings, reconcileConnectors, resolveConnectorEnds } from "../src/features/canvas/connectorBinding.js";
import { cellsIn } from "../src/features/canvas/table/tableModel.js";

const base = { version: 1, angle: 0, isDeleted: false, groupIds: [], boundElements: [], backgroundColor: "transparent" };
const box = (id, x, y, width = 150, height = 80) => ({ ...base, id, type: "rectangle", x, y, width, height });
const path = (id, ways, extra = {}) => { const [[x, y]] = ways; return { ...base, id, type: "arrow", x, y, width: 1, height: 1, points: ways.map(([a, b]) => [a - x, b - y]), startBinding: null, endBinding: null, ...extra }; };
const attach = (scene, id) => {
  const one = scene.find((el) => el.id === id);
  const snaps = resolveConnectorEnds(getAbsolutePoints(one), scene.filter((el) => el.id !== id && isConnectableShape(el)), { type: one.type, excludeIds: [id], scene });
  let next = one;
  for (const which of ["start", "end"]) next = { ...next, ...getBindingChanges(next, which, snaps[which], scene).patch };
  return scene.map((el) => (el.id === id ? next : el));
};
const settle = (scene, memory) => applyReconcile(scene, reconcileConnectors(scene, { memory }));
const shift = (scene, id, dx, dy) => scene.map((el) => (el.id === id ? { ...el, x: el.x + dx, y: el.y + dy, version: el.version + 1 } : el));
const way = (scene, id) => getAbsolutePoints(scene.find((el) => el.id === id)).map(({ x, y }) => [Math.round(x), Math.round(y)]);

test("an arrow out of a box and back to it is attached and moves with it, corners and all", () => {
  const loop = [[150, 20], [240, 20], [240, 60], [150, 60]];
  const memory = createConnectorMemory();
  let scene = settle(attach([box("a", 0, 0), path("loop", loop)], "loop"), memory);
  const { start, end } = readConnectorBindings(scene[1]);
  assert.deepEqual([start?.elementId, end?.elementId], ["a", "a"]);
  for (let step = 0; step < 5; step += 1) scene = settle(shift(scene, "a", 20, 7), memory);
  assert.deepEqual(way(scene, "loop"), loop.map(([x, y]) => [x + 100, y + 35]));
  const inside = attach([box("a", 0, 0), path("flat", [[150, 20], [100, 40], [150, 60]])], "flat");
  assert.deepEqual(readConnectorBindings(inside[1]), { start: null, end: null }, "a sketch inside the box is no loop");
});

test("the bends come along when both boxes move, and a drawn curve is worked out anew", () => {
  const memory = createConnectorMemory();
  let scene = settle(attach([box("a", 0, 0), box("b", 400, 0), path("bent", [[150, 40], [275, 120], [400, 40]])], "bent"), memory);
  scene = settle(shift(shift(scene, "a", 0, 50), "b", 0, 50), memory);
  assert.deepEqual(way(scene, "bent"), [[150, 90], [275, 170], [400, 90]]);
  const curve = [[150, 40], curveBend([150, 40], [400, 40]), [400, 40]];
  const other = createConnectorMemory();
  let curved = settle(attach([box("a", 0, 0), box("b", 400, 0), path("curve", curve, { roundness: { type: 2 } })], "curve"), other);
  curved = settle(shift(curved, "b", 100, 200), other);
  assert.deepEqual(way(curved, "curve")[1], curveBend([150, 40], [500, 240]).map(Math.round));
});

test("words longer than their arrow stand beside it, clear of the boxes", () => {
  const scene = [box("a", 0, 0), box("b", 220, 0)], arrow = path("x", [[150, 40], [220, 40]]);
  const at = (width, height = 25) => ({ x: 185 - width / 2, y: 40 - height / 2 });
  assert.deepEqual(labelSpot(arrow, { width: 20, height: 25 }, at(20), scene), at(20), "room enough");
  assert.equal(labelSpot(arrow, { width: 50, height: 25 }, at(50), scene).y, 40 - 8 - 25, "just over the line");
  assert.equal(labelSpot(arrow, { width: 150, height: 25 }, at(150), scene).y, -8 - 25, "over the boxes");
  const tall = [box("a", 0, -400, 150, 800), box("b", 220, -400, 150, 800)];
  assert.equal(labelSpot(arrow, { width: 150, height: 25 }, at(150), tall).y, 7, "never far away");
  const down = path("y", [[75, 80], [75, 120]]), spot = labelSpot(down, { width: 60, height: 25 }, { x: 45, y: 87.5 }, [box("a", 0, 0), box("c", 0, 120)]);
  assert.deepEqual(spot, { x: 83, y: 87.5 });
});

test("cells of a spreadsheet are found, code and prose are not", () => {
  assert.deepEqual(cellsIn("a\tb\r\n1\t\r\n"), [["a", "b"], ["1", ""]]);
  assert.deepEqual(cellsIn("name,age\nAnn,3"), [["name", "age"], ["Ann", "3"]]);
  for (const text of ["Dear Ann, hello\nYours, Bo", "\tif (a) {\n\treturn 1;", "one\ttwo", "10\n20\n30", Array(101).fill("a\tb").join("\n")]) assert.equal(cellsIn(text), null, text.slice(0, 20));
});

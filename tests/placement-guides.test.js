import test from "node:test";
import assert from "node:assert/strict";
import { clientToScene, sceneToCanvasPixel } from "../src/features/canvas/alignmentGuides.js";
import { pointTargets, snapPoint } from "../src/features/canvas/dragSnap.js";

const words = { id: "words", type: "text", x: 100, y: 100, width: 140, height: 25 };
const box = { id: "box", type: "rectangle", x: 100, y: 100, width: 140, height: 80 };
const near = (elements, x, y, tool, more = {}) => {
  const { lines, indent, ...at } = snapPoint({ x, y }, pointTargets(elements, tool), { tool, ...more });
  return { at: [at.x, at.y], lines, indent };
};

test("a text starts exactly under the one above, or one step in; never pulled up or down", () => {
  assert.deepEqual(near([words], 104, 170, "text"), { at: [100, 170], lines: [{ axis: "x", at: 100, from: 100, to: 170 }], indent: null });
  assert.deepEqual(near([words], 126, 170, "text").at, [124, 170]);
  assert.deepEqual(near([words], 126, 170, "text").indent, { axis: "x", at: 170, from: 100, to: 124 });
  assert.deepEqual(near([words], 126, 170, "text").lines, [{ axis: "x", at: 124, from: 125, to: 170 }], "under the words, not through them");
  assert.deepEqual(near([words], 134, 170, "text").at, [134, 170], "one step only: two so close together fought over the pointer");
  assert.deepEqual(near([words], 400, 112, "text").at, [400, 112]);
});

test("a shape begins level with its neighbour, and in line with either side", () => {
  assert.deepEqual(near([box], 400, 97, "rectangle").at, [400, 100]);
  assert.deepEqual(near([box], 400, 183, "ellipse").at, [400, 180]);
  assert.deepEqual(near([box], 243, 300, "triangle").at, [240, 300]);
  assert.deepEqual(near([box], 172, 300, "rectangle").at, [172, 300], "a corner is not put on a middle");
  assert.deepEqual(near([box], 103, 98, "rectangle").lines.length, 2);
});

test("a box around words, and a line under them, are left alone; a line beside them points at their middle", () => {
  assert.deepEqual(near([words], 95, 96, "rectangle").at, [95, 96]);
  assert.deepEqual(near([words], 97, 200, "rectangle").at, [100, 200]);
  assert.deepEqual(near([words], 160, 127, "line").at, [160, 127]);
  assert.deepEqual(near([words], 400, 115, "line").at, [400, 112.5]);
});

test("an arrow meets sides and middles, and comes out level or upright from where it began", () => {
  assert.deepEqual(near([box], 243, 137, "arrow").at, [240, 140]);
  assert.deepEqual(near([], 400, 53, "arrow", { from: { x: 100, y: 50 } }).at, [400, 50]);
  assert.deepEqual(near([], 104, 300, "line", { from: { x: 100, y: 50 } }).at, [100, 300]);
  assert.deepEqual(near([], 110, 53, "line", { from: { x: 100, y: 50 } }).at, [110, 53], "a short one goes where it is put");
  assert.deepEqual(near([], 400, 53, "rectangle", { from: { x: 100, y: 50 } }).at, [400, 53]);
});

test("lines meet the corners of a hexagon; an open line guides lines only", () => {
  const hexagon = { id: "hex", type: "line", x: 500, y: 300, width: 80, height: 70,
    points: [[20, 0], [60, 0], [80, 35], [60, 70], [20, 70], [0, 35], [20, 0]] };
  assert.equal(near([hexagon], 583, 200, "line").at[0], 580);
  assert.equal(near([hexagon], 562, 200, "line").at[0], 560);
  assert.equal(near([hexagon], 700, 372, "rectangle").at[1], 370);
  const open = { ...hexagon, points: [[0, 0], [80, 70]] };
  assert.equal(near([open], 700, 372, "rectangle").at[1], 372);
  assert.equal(near([open], 700, 372, "arrow").at[1], 370);
});

test("how near is counted on screen; far, deleted and bound things never guide", () => {
  assert.deepEqual(near([box], 400, 95, "rectangle", { zoom: 2 }).at, [400, 95]);
  assert.deepEqual(near([box], 400, 90, "rectangle", { zoom: 0.5 }).at, [400, 100]);
  assert.deepEqual(near([box], 900, 102, "rectangle").at, [900, 102]);
  assert.deepEqual(near([{ ...box, isDeleted: true }, { ...words, containerId: "box" }], 100, 300, "text").lines, []);
});

test("client -> scene is the inverse of scene -> canvas pixel", () => {
  const appState = { scrollX: -40, scrollY: 25, zoom: { value: 2 } };
  const rect = { left: 10, top: 20 };
  const scene = clientToScene(210, 220, rect, appState);
  assert.equal(scene.zoom, 2);
  assert.equal(sceneToCanvasPixel(scene.x, appState.scrollX, 2), 200);
  assert.equal(sceneToCanvasPixel(scene.y, appState.scrollY, 2), 200);
});

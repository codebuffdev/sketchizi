import test from "node:test";
import assert from "node:assert/strict";
import { getBoardFrames, numberNewFrames, planNextSlide } from "../src/features/frames/frameModel.js";

const frame = (id, x, name = null, order) => ({ id, type: "frame", x, y: 0, width: 200, height: 100, name, version: 1, ...(order ? { customData: { frameOrder: order } } : null) });
const slides = (elements) => getBoardFrames(elements).map(({ id, name }) => `${id}:${name}`);

test("a new frame gets the next number and the last place, wherever it is drawn", () => {
  const one = numberNewFrames([frame("a", 500)], new Set(["a"]));
  assert.deepEqual(slides(one), ["a:Frame 1"]);
  const two = numberNewFrames([...one, frame("b", 0)], new Set(["b"]));
  assert.deepEqual(slides(two), ["a:Frame 1", "b:Frame 2"]);
  assert.equal(two[0], one[0]);
});

test("a copy gets its own number, a name someone gave stays", () => {
  const next = numberNewFrames([frame("a", 0, "Intro", 1), frame("b", 300, "Frame 2", 2), frame("copy", 310, "Frame 2", 2), frame("own", 900, "End")], new Set(["copy", "own"]));
  assert.deepEqual(slides(next), ["a:Intro", "b:Frame 2", "copy:Frame 3", "own:End"]);
});

test("frames without a name from before are numbered along, without clashing", () => {
  const next = numberNewFrames([frame("a", 0), frame("b", 300, "Frame 1"), frame("c", 600)], new Set(["c"]));
  assert.deepEqual(slides(next), ["a:Frame 2", "b:Frame 1", "c:Frame 3"]);
});

test("nothing new, nothing changed", () => {
  const scene = [frame("a", 0)];
  assert.equal(numberNewFrames(scene, new Set()), scene);
  const numbered = numberNewFrames(scene, new Set(["a"]));
  assert.equal(numberNewFrames(numbered, new Set(["a"])), numbered);
});

test("the next slide is as large as the last one, beside it or below it, and never over something", () => {
  const box = (x, y, width = 400, height = 200) => ({ x, y, width, height });
  assert.deepEqual(planNextSlide([box(100, 50)]), box(540, 50));
  assert.deepEqual(planNextSlide([box(0, 0), box(0, 240)]), box(0, 480), "a column goes on down");
  assert.deepEqual(planNextSlide([box(0, 0)], [[0, 0, 400, 200], [500, 100, 700, 150], [720, 0, 900, 90], [440, 300, 900, 400]]), box(940, 0));
});

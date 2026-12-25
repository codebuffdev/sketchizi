import test from "node:test";
import assert from "node:assert/strict";
import { getBoardFrames, moveFrame, reorderFrames } from "../src/features/frames/frameModel.js";
import { presenterAction } from "../src/features/frames/presenterKeys.js";

const frame = (id, x, extra = {}) => ({ id, type: "frame", x, y: 0, width: 400, height: 300, version: 3, ...extra });

test("a frame moves to a new place in the order, never past an end", () => {
  assert.deepEqual(moveFrame(["a", "b", "c"], "c", 0), ["c", "a", "b"]);
  assert.deepEqual(moveFrame(["a", "b", "c"], "a", 9), ["b", "c", "a"]);
  assert.deepEqual(moveFrame(["a", "b", "c"], "b", -4), ["b", "a", "c"]);
  assert.deepEqual(moveFrame(["a", "b"], "gone", 0), ["a", "b"]);
});

test("a new order is kept on the frames, keeps their other data and leaves everything else untouched", () => {
  const box = { id: "box", type: "rectangle", x: 0, y: 0 };
  const scene = [frame("a", 0), frame("b", 500, { customData: { frameOrder: 2, tag: "x" } }), frame("c", 1000), box];
  const next = reorderFrames(scene, ["c", "b", "a"]);
  assert.deepEqual(getBoardFrames(next).map(({ id }) => id), ["c", "b", "a"]);
  assert.equal(next[1], scene[1], "a frame that keeps its number is not rewritten");
  assert.equal(next[3], box);
  assert.equal(next[0].version, 4);
  assert.deepEqual(reorderFrames(next, ["b", "c", "a"])[1].customData, { frameOrder: 1, tag: "x" });
  // A frame drawn afterwards comes last until it is moved.
  assert.deepEqual(getBoardFrames([...next, frame("d", -900)]).map(({ id }) => id), ["c", "b", "a", "d"]);
});

test("while presenting only slide keys act; the browser keeps its own", () => {
  const act = (key, extra) => presenterAction({ key, ...extra });
  assert.equal(act("ArrowRight"), "next");
  assert.equal(act("PageUp"), "back");
  assert.equal(act("Escape"), "exit");
  assert.equal(act("l"), "laser");
  assert.deepEqual(["p", "e", "z", "+", "-", "0"].map((key) => act(key)), ["pen", "erase", "zoom", "in", "out", "full"]);
  assert.equal(act("z", { ctrlKey: true }), "undo"); // a line of the pen, never the drawing
  for (const key of ["r", "t", "n", "k", "Delete", "?", "/", "Tab"]) assert.equal(act(key), "", key);
  for (const key of ["k", "v", "a", "s"]) assert.equal(act(key, { ctrlKey: true }), "", `Ctrl+${key}`);
  assert.equal(act("r", { ctrlKey: true }), "browser");
  assert.equal(act("F11"), "browser");
  assert.equal(act("Tab", { altKey: true }), "browser");
});

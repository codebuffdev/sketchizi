import test from "node:test";
import assert from "node:assert/strict";
import { applyStrayMoves, clientToScene, isCreatingTool, planStrayMoves, pointInFrames } from "../frameContainment.js";

const frame = (id, x, y = 0, width = 960, height = 560) => ({ id, type: "frame", x, y, width, height });
const rect = (id, x, y, width = 100, height = 60, extra = {}) => ({ id, type: "rectangle", x, y, width, height, version: 1, ...extra });
const frames = [frame("f1", 0), frame("f2", 1360)];

test("creating vs non-creating tools", () => {
  for (const tool of ["rectangle", "arrow", "text", "freedraw", "image", "custom"]) assert.equal(isCreatingTool(tool), true, tool);
  for (const tool of ["selection", "hand", "eraser", "laser", "frame", "lasso"]) assert.equal(isCreatingTool(tool), false, tool);
});

test("pointInFrames and clientToScene", () => {
  assert.equal(pointInFrames(frames, { x: 500, y: 300 }), true);
  assert.equal(pointInFrames(frames, { x: 1100, y: 300 }), false); // the gap between frames
  assert.equal(pointInFrames(frames, { x: -5, y: 300 }), false);
  const state = { zoom: { value: 2 }, scrollX: 10, scrollY: -5, offsetLeft: 4, offsetTop: 40 };
  assert.deepEqual(clientToScene(state, 104, 140), { x: 40, y: 55 });
});

test("elements touching a frame are left alone", () => {
  assert.equal(planStrayMoves([rect("a", 900, 100)], frames).size, 0); // straddles the right edge
  assert.equal(planStrayMoves([rect("b", 50, 50)], frames).size, 0);
});

test("a stray in the gap snaps into the nearest frame", () => {
  const moves = planStrayMoves([rect("a", 1100, 200)], frames);
  const move = moves.get("a");
  assert.equal(move.frameId, "f1"); // centre x 1150 is 670 from f1's centre (480) and 690 from f2's (1840)
});

test("nearest frame is chosen by centre distance and the element ends fully inside", () => {
  const [stray] = [rect("s", 1250, 100)]; // gap, nearer to f2
  const moved = applyStrayMoves([stray], planStrayMoves([stray], frames))[0];
  assert.equal(moved.frameId, "f2");
  assert.ok(moved.x >= 1360 && moved.x + moved.width <= 2320);
  assert.ok(moved.version > stray.version);
});

test("stray far below a frame is pulled up inside it", () => {
  const stray = rect("s", 300, 2000);
  const moved = applyStrayMoves([stray], planStrayMoves([stray], frames))[0];
  assert.equal(moved.frameId, "f1");
  assert.equal(moved.y + moved.height, 560);
  assert.equal(moved.x, 300);
});

test("groups and bound text move as one unit", () => {
  const a = rect("a", 1100, 3000, 100, 60, { groupIds: ["g"] });
  const b = rect("b", 1250, 3000, 100, 60, { groupIds: ["g"] });
  const text = { id: "t", type: "text", x: 1110, y: 3010, width: 40, height: 20, containerId: "a", version: 1 };
  const moves = planStrayMoves([a, b, text], frames);
  assert.equal(moves.size, 3);
  const { dx, dy } = moves.get("a");
  assert.deepEqual(moves.get("b"), moves.get("a"));
  assert.equal(moves.get("t").dx, dx);
  assert.equal(moves.get("t").dy, dy);
});

test("linear elements use their points, deleted and frame elements are ignored", () => {
  const arrow = { id: "ar", type: "arrow", x: 5000, y: 5000, width: 80, height: 40, points: [[0, 0], [80, 40]], version: 1 };
  assert.equal(planStrayMoves([arrow], frames).size, 1);
  assert.equal(planStrayMoves([rect("d", 5000, 5000, 10, 10, { isDeleted: true }), ...frames], frames).size, 0);
});

test("no frames means nothing to snap into", () => {
  assert.equal(planStrayMoves([rect("a", 9, 9)], []).size, 0);
});

import { planFrameRestore, restoreFrames } from "../frameContainment.js";

const alive = (...ids) => new Set(ids);
const dead = (f) => ({ ...f, isDeleted: true, version: 1 });

test("select-all + delete: every frame went, all come back", () => {
  const els = [dead(frame("f1", 0)), dead(frame("f2", 1360)), dead(frame("f3", 2720)), rect("a", 10, 10, 5, 5, { isDeleted: true })];
  const plan = planFrameRestore(alive("f1", "f2", "f3"), els);
  assert.deepEqual([...plan.restoreIds].sort(), ["f1", "f2", "f3"]);
  assert.equal(plan.reason, "bulk");
  const back = restoreFrames(els, plan.restoreIds);
  assert.equal(back.find((e) => e.id === "f2").isDeleted, false);
  assert.ok(back.find((e) => e.id === "f2").version > 1);
  assert.equal(back.find((e) => e.id === "a").isDeleted, true); // the content stays deleted
});

test("the last frame can never be deleted", () => {
  const plan = planFrameRestore(alive("f1"), [dead(frame("f1", 0))]);
  assert.deepEqual([...plan.restoreIds], ["f1"]);
  assert.equal(plan.reason, "last");
});

test("deleting one frame while others remain is allowed", () => {
  const plan = planFrameRestore(alive("f1", "f2"), [dead(frame("f1", 0)), frame("f2", 1360)]);
  assert.equal(plan.restoreIds.size, 0);
});

test("two frames at once is a bulk delete even when a third survives", () => {
  const plan = planFrameRestore(alive("f1", "f2", "f3"), [dead(frame("f1", 0)), dead(frame("f2", 1360)), frame("f3", 2720)]);
  assert.deepEqual([...plan.restoreIds].sort(), ["f1", "f2"]);
});

test("frames that were already deleted earlier are not resurrected", () => {
  const plan = planFrameRestore(alive("f2"), [dead(frame("f1", 0)), frame("f2", 1360)]);
  assert.equal(plan.restoreIds.size, 0);
});

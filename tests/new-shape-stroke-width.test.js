import test from "node:test";
import assert from "node:assert/strict";
import { attachNewShapeStrokeWidth, newShapeStrokeWidth } from "../src/features/canvas/newShapeStrokeWidth.js";

const state = (type, strokeWidth, currentItemStrokeWidth) => ({ newElement: { id: type, type, strokeWidth }, currentItemStrokeWidth });

test("a new shape or line gets the dock's width; everything else is left alone", () => {
  for (const type of ["rectangle", "diamond", "ellipse", "line", "arrow"]) assert.equal(newShapeStrokeWidth(state(type, 4, 6)), 6);
  assert.equal(newShapeStrokeWidth(state("rectangle", 4, 4)), null);
  assert.equal(newShapeStrokeWidth(state("rectangle", 2, undefined)), null);
  assert.equal(newShapeStrokeWidth(state("freedraw", 2, 6)), null, "the pen has its own scale");
  assert.equal(newShapeStrokeWidth({ newElement: null, currentItemStrokeWidth: 6 }), null);
});

test("each shape is corrected once, so a later width change is never overridden", () => {
  let notify; let stopped = false; const calls = [];
  const detach = attachNewShapeStrokeWidth({
    onChange: (callback) => { notify = callback; return () => { stopped = true; }; },
    mutateElement: (element, patch) => { calls.push(patch); Object.assign(element, patch); },
  });
  const drawing = state("line", 4, 6);
  notify([], drawing); notify([], drawing);
  drawing.newElement.strokeWidth = 1;
  notify([], drawing);
  assert.deepEqual(calls, [{ strokeWidth: 6 }]);
  detach();
  assert.equal(stopped, true);
});

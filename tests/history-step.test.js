import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isHistoryShortcut, watchHistorySteps } from "../src/features/canvas/historyStep.js";

const key = (props) => Object.assign(new Event("keydown"), props);

test("undo and redo shortcuts are recognised, plain and Alt keys are not", () => {
  assert.ok(isHistoryShortcut({ ctrlKey: true, key: "z" }));
  assert.ok(isHistoryShortcut({ metaKey: true, shiftKey: true, key: "Z" }));
  assert.ok(isHistoryShortcut({ ctrlKey: true, key: "я", code: "KeyZ" }), "other keyboard layouts");
  assert.ok(isHistoryShortcut({ ctrlKey: true, key: "y" }));
  assert.ok(!isHistoryShortcut({ key: "z" }));
  assert.ok(!isHistoryShortcut({ ctrlKey: true, altKey: true, key: "z" }));
  assert.ok(!isHistoryShortcut({ ctrlKey: true, key: "c" }));
});

test("a step is active right after undo or redo and ends by itself", async () => {
  const target = new EventTarget();
  const steps = watchHistorySteps(target);
  assert.equal(steps.isActive(), false);
  target.dispatchEvent(key({ key: "a" }));
  assert.equal(steps.isActive(), false);
  target.dispatchEvent(key({ key: "z", ctrlKey: true }));
  assert.equal(steps.isActive(), true);
  await new Promise((resolve) => setTimeout(resolve, 220));
  assert.equal(steps.isActive(), false);
  steps.stop();
  target.dispatchEvent(key({ key: "z", ctrlKey: true }));
  assert.equal(steps.isActive(), false);
});

test("while undoing, the canvas treats no moved arrow end as an edit by the user", () => {
  const canvas = readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");
  assert.match(canvas, /const selectedIds = historyStepsRef\.current\?\.isActive\(\) \? \[\]/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { elementsAddedSince, isWelcomeSurfaceOpen, swallowIfWelcomeSurfaceOpen } from "../src/features/canvas/welcomeSurfaceGuard.js";
import { chapterActivityStore } from "../src/features/canvas/chapterActivity.js";

const doc = (open) => ({ querySelector: () => (open ? {} : null) });
const fakeEvent = () => {
  const calls = [];
  return { calls, preventDefault: () => calls.push("prevent"), stopPropagation: () => calls.push("stop"), stopImmediatePropagation: () => calls.push("stopImmediate") };
};

test("paste/drop is swallowed only while the launch modal is open", () => {
  const open = fakeEvent();
  assert.equal(swallowIfWelcomeSurfaceOpen(open, doc(true)), true);
  assert.deepEqual(open.calls, ["prevent", "stop", "stopImmediate"]);
  const closed = fakeEvent();
  assert.equal(swallowIfWelcomeSurfaceOpen(closed, doc(false)), false);
  assert.deepEqual(closed.calls, []);
  assert.equal(isWelcomeSurfaceOpen(doc(true)), true);
});

test("elements that appear after the modal opened are identified", () => {
  const baseline = new Set(["a"]);
  const added = elementsAddedSince(baseline, [{ id: "a" }, { id: "img", type: "image" }]);
  assert.deepEqual(added.map((e) => e.id), ["img"]);
  assert.deepEqual(elementsAddedSince(new Set(), []), []);
});

test("a fresh chapter reusing an id does not inherit a stale record", () => {
  const store = new Map();
  globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  chapterActivityStore.mergeServer("canvas-1", { createdAt: "2026-10-14T09:00:00Z", updatedAt: "2026-11-18T09:00:00Z", activityHistory: [] });
  chapterActivityStore.reset("canvas-1", Date.parse("2026-11-29T10:00:00Z"));
  const record = chapterActivityStore.get("canvas-1");
  assert.equal(record.createdAt, "2026-11-29T10:00:00.000Z");
  assert.equal(record.updatedAt, null);
  assert.deepEqual(record.history, []);
});

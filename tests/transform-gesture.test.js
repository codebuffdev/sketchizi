import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isTransformGestureActive, selectedIdsKey } from "../src/features/canvas/transformGesture.js";
import { createTrailingCoalescer } from "../src/features/canvas/textEditCoalescing.js";
import { readAppSourceSync } from "./helpers/app-source.js";

test("a move, resize, rotate or line-point drag counts as a transform gesture", () => {
  assert.equal(isTransformGestureActive({ selectedElementsAreBeingDragged: true }), true);
  assert.equal(isTransformGestureActive({ isResizing: true }), true);
  assert.equal(isTransformGestureActive({ isRotating: true }), true);
  assert.equal(isTransformGestureActive({ resizingElement: { id: "a" } }), true);
  assert.equal(isTransformGestureActive({ selectedLinearElement: { isDragging: true } }), true);
});

test("idle, hovering, drawing and typing are not transform gestures", () => {
  assert.equal(isTransformGestureActive(null), false);
  assert.equal(isTransformGestureActive(undefined), false);
  assert.equal(isTransformGestureActive({}), false);
  assert.equal(isTransformGestureActive({ selectedElementsAreBeingDragged: false, isResizing: false, isRotating: false, resizingElement: null }), false);
  assert.equal(isTransformGestureActive({ selectedLinearElement: { isDragging: false } }), false);
  assert.equal(isTransformGestureActive({ newElement: { type: "freedraw" } }), false);
  assert.equal(isTransformGestureActive({ editingTextElement: { id: "t" } }), false);
});

test("selection key depends on which elements are selected, not on their versions or order", () => {
  assert.equal(selectedIdsKey(null), "");
  assert.equal(selectedIdsKey({}), "");
  assert.equal(selectedIdsKey({ selectedElementIds: {} }), "");
  assert.equal(selectedIdsKey({ selectedElementIds: { a: true } }), "a");
  assert.equal(selectedIdsKey({ selectedElementIds: { a: true, b: false } }), "a");
  assert.equal(selectedIdsKey({ selectedElementIds: { b: true, a: true } }), selectedIdsKey({ selectedElementIds: { a: true, b: true } }));
  assert.notEqual(selectedIdsKey({ selectedElementIds: { a: true } }), selectedIdsKey({ selectedElementIds: { a: true, b: true } }));
});

test("coalescer accepts a function for its max wait so collaboration can tighten it live", () => {
  let now = 0;
  const timers = [];
  const runs = [];
  let collaborating = false;
  const coalescer = createTrailingCoalescer((value) => runs.push(value), {
    idleMs: 100,
    maxWaitMs: () => (collaborating ? 150 : 2000),
    setTimer: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length - 1; },
    clearTimer: (id) => { if (timers[id]) timers[id].cancelled = true; },
    now: () => now,
  });
  const fire = () => {
    const due = timers.filter((timer) => !timer.cancelled && !timer.fired && timer.at <= now);
    due.forEach((timer) => { timer.fired = true; timer.fn(); });
  };

  // A drag streaming a change every 16ms never goes idle; solo, it still lands at the 2000ms ceiling.
  for (now = 0; now < 1900; now += 16) { coalescer.schedule(now); fire(); }
  assert.deepEqual(runs, [], "no run before the solo ceiling");
  for (; now < 2100; now += 16) { coalescer.schedule(now); fire(); }
  assert.ok(runs.length >= 1, "ran once the 2000ms ceiling passed");

  // While collaborating the ceiling is 150ms, so peers keep seeing movement.
  runs.length = 0;
  timers.length = 0;
  collaborating = true;
  const base = now;
  for (now = base; now < base + 400; now += 16) { coalescer.schedule(now); fire(); }
  assert.ok(runs.length >= 2, `expected at least two runs in 400ms of streaming, got ${runs.length}`);
});

test("a number still works as the max wait", () => {
  let now = 0;
  const timers = [];
  const runs = [];
  const coalescer = createTrailingCoalescer(() => runs.push(now), {
    idleMs: 100, maxWaitMs: 500,
    setTimer: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length - 1; },
    clearTimer: (id) => { if (timers[id]) timers[id].cancelled = true; },
    now: () => now,
  });
  for (now = 0; now < 700; now += 16) {
    coalescer.schedule();
    timers.filter((timer) => !timer.cancelled && !timer.fired && timer.at <= now).forEach((timer) => { timer.fired = true; timer.fn(); });
  }
  assert.ok(runs.length >= 1 && runs[0] <= 560, `first run at ${runs[0]}`);
});

test("App defers the heavy pipeline mid-gesture and still runs it when the gesture settles", () => {
  const app = readAppSourceSync();
  assert.match(app, /isTransformGestureActive\(appState\) && selectionUnchanged/);
  assert.match(app, /transformCoalescerRef\.current\.schedule\(elements, appState, activeCanvasIdRef\.current\)/);
  // The settled change must cancel any pending deferred run and fall through to the normal pipeline.
  assert.match(app, /transformCoalescerRef\.current\.cancel\(\);\s*\n\s*const coalescer = textEditCoalescerRef\.current;/);
  // Leaving the page flushes a pending run so a drag is never lost.
  assert.match(app, /transformCoalescer\.flush\(\)/);
  // A collaborator's update must never be deferred.
  assert.match(app, /!collaborationRemoteUpdateRef\.current\) \{\s*\n\s*transformCoalescerRef/);
});

test("autosave bookkeeping no longer re-renders the app on every scene change", () => {
  const source = readFileSync(new URL("../src/features/persistence/useSketchPersistence.js", import.meta.url), "utf8");
  assert.match(source, /current\.state === "pending" && !current\.error \? current : \{ \.\.\.current, state: "pending", error: null \}/);
});

test("canvas keeps the docks out of per-frame renders while a gesture runs", () => {
  const source = readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");
  assert.match(source, /const PrimaryDock = memo\(PrimaryDockBase\)/);
  assert.match(source, /const ToolOptionsDock = memo\(ToolOptionsDockBase\)/);
  assert.match(source, /if \(!gestureActiveRef\.current\) dockRevisionRef\.current = canvasRevision/);
  assert.match(source, /gestureActiveRef\.current = isTransformGestureActive\(appState\)/);
  assert.match(source, /if \(!isTransformGestureActive\(appState\)\) containerAutoExpand\.onSceneChange/);
  // Releasing the pointer always unfreezes the docks, whatever Excalidraw reported last.
  assert.match(source, /addEventListener\("pointerup", releaseGesture, true\)/);
  assert.match(source, /addEventListener\("blur", releaseGesture\)/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { computeFocalCamera, pickResetFocus, resetView } from "../src/features/canvas/focalZoom.js";

const screenOf = (p, c) => ({ x: (p.x + c.scrollX) * c.zoom, y: (p.y + c.scrollY) * c.zoom });
const base = { width: 1000, height: 800, scrollX: 0, scrollY: 0, zoom: 1 };

test("focus stays locked under its on-screen position when zooming", () => {
  const focus = { x: 700, y: 300 };
  const cam = computeFocalCamera({ ...base, focus, nextZoom: 2 });
  assert.deepEqual(screenOf(focus, cam), { x: 700, y: 300 });
});

test("off-screen focus is pulled back inside the 64px margin", () => {
  const focus = { x: 1500, y: -200 };
  const cam = computeFocalCamera({ ...base, focus, nextZoom: 1.2 });
  const screen = screenOf(focus, cam);
  assert.ok(Math.abs(screen.x - 936) < 1e-9 && Math.abs(screen.y - 64) < 1e-9);
});

test("zoom is clamped to bounds", () => {
  assert.equal(computeFocalCamera({ ...base, focus: { x: 0, y: 0 }, nextZoom: 99 }).zoom, 8);
  assert.equal(computeFocalCamera({ ...base, focus: { x: 0, y: 0 }, nextZoom: 0.001 }).zoom, 0.1);
});

test("Reset View lands on the selected element, not the viewport centre", () => {
  const selection = { id: "a", x: 4000, y: 2500, width: 200, height: 100 };
  let applied = null;
  const api = {
    getAppState: () => ({ scrollX: -1000, scrollY: -800, zoom: { value: 0.2 }, width: 1000, height: 800, selectedElementIds: { a: true } }),
    getSceneElements: () => [selection, { id: "b", x: 0, y: 0, width: 50, height: 50 }],
    updateScene: ({ appState }) => { applied = appState; },
  };
  resetView(api);
  assert.equal(applied.zoom.value, 1);
  // element centre (4100, 2550) sits at the middle of the 1000x800 viewport
  assert.deepEqual(screenOf({ x: 4100, y: 2550 }, { scrollX: applied.scrollX, scrollY: applied.scrollY, zoom: 1 }), { x: 500, y: 400 });
});

test("pickResetFocus: selection > on-screen clicked point > viewport centre", () => {
  const viewport = { x: 0, y: 0, width: 1000, height: 800 };
  const viewportCenter = { x: 500, y: 400 };
  assert.deepEqual(pickResetFocus({ selectionCenter: { x: 9, y: 9 }, clickedPoint: { x: 100, y: 100 }, viewport, viewportCenter }), { x: 9, y: 9 });
  assert.deepEqual(pickResetFocus({ selectionCenter: null, clickedPoint: { x: 100, y: 100 }, viewport, viewportCenter }), { x: 100, y: 100 });
  assert.deepEqual(pickResetFocus({ selectionCenter: null, clickedPoint: { x: 5000, y: 100 }, viewport, viewportCenter }), viewportCenter);
  assert.deepEqual(pickResetFocus({ selectionCenter: null, clickedPoint: null, viewport, viewportCenter }), viewportCenter);
});

import test from "node:test";
import assert from "node:assert/strict";
import { computeBelowToolbarPlacement, isRectOutsideViewport, sceneRectToClientRect } from "../src/features/canvas/spatialText/toolbarPlacement.js";

const viewport = { left: 0, top: 0, right: 1000, bottom: 800 };
const toolbar = { width: 300, height: 40 };
const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });

test("default: 14px below the element, centred on it", () => {
  const p = computeBelowToolbarPlacement({ element: rect(400, 200, 200, 100), toolbar, viewport });
  assert.equal(p.placement, "below");
  assert.equal(p.top, 300 + 14);
  assert.equal(p.left, 500 - 150);
});

test("flips 14px above when clearance under the element is under 90px", () => {
  const p = computeBelowToolbarPlacement({ element: rect(400, 650, 200, 100), toolbar, viewport });
  assert.equal(p.placement, "above");
  assert.equal(p.top, 650 - 14 - 40);
});

test("exactly 90px of clearance stays below", () => {
  const p = computeBelowToolbarPlacement({ element: rect(400, 610, 200, 100), toolbar, viewport });
  assert.equal(p.placement, "below");
});

test("never flips above when it would not fit; stays below and is clamped inside the viewport", () => {
  const p = computeBelowToolbarPlacement({ element: rect(400, 10, 200, 770), toolbar, viewport });
  assert.equal(p.placement, "below");
  assert.ok(p.top + toolbar.height <= viewport.bottom);
});

test("horizontal clamp keeps the toolbar inside both viewport edges", () => {
  const left = computeBelowToolbarPlacement({ element: rect(-100, 200, 100, 50), toolbar, viewport });
  assert.equal(left.left, 8);
  const right = computeBelowToolbarPlacement({ element: rect(950, 200, 100, 50), toolbar, viewport });
  assert.equal(right.left, 1000 - 300 - 8);
});

test("scene -> client conversion follows zoom, scroll and canvas origin (not raw scene coords)", () => {
  const r = sceneRectToClientRect({ x: 100, y: 50, width: 200, height: 80 }, { scrollX: -40, scrollY: 10, zoom: { value: 2 } }, { left: 60, top: 30 });
  assert.deepEqual(r, { left: (100 - 40) * 2 + 60, top: (50 + 10) * 2 + 30, right: 180 + 400, bottom: 150 + 160, width: 400, height: 160 });
});

test("toolbar tracks zoom: same scene rect, different zoom -> different, still on-screen placement", () => {
  const scene = { x: 100, y: 100, width: 100, height: 40 };
  const at1 = sceneRectToClientRect(scene, { scrollX: 0, scrollY: 0, zoom: 1 });
  const at3 = sceneRectToClientRect(scene, { scrollX: 0, scrollY: 0, zoom: 3 });
  const p1 = computeBelowToolbarPlacement({ element: at1, toolbar, viewport });
  const p3 = computeBelowToolbarPlacement({ element: at3, toolbar, viewport });
  assert.equal(p1.top, at1.bottom + 14);
  assert.equal(p3.top, at3.bottom + 14);
  assert.notEqual(p1.top, p3.top);
});

test("pan moves the toolbar with the element", () => {
  const scene = { x: 100, y: 100, width: 100, height: 40 };
  const a = computeBelowToolbarPlacement({ element: sceneRectToClientRect(scene, { scrollX: 0, scrollY: 0, zoom: 1 }), toolbar, viewport });
  const b = computeBelowToolbarPlacement({ element: sceneRectToClientRect(scene, { scrollX: 0, scrollY: 50, zoom: 1 }), toolbar, viewport });
  assert.equal(b.top - a.top, 50);
});

test("isRectOutsideViewport", () => {
  assert.equal(isRectOutsideViewport(rect(2000, 0, 10, 10), viewport), true);
  assert.equal(isRectOutsideViewport(rect(10, 10, 10, 10), viewport), false);
});

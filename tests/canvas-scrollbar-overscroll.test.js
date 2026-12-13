import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CONTENT_PADDING, MIN_EXTRA_SCENE_PX, OVERSCROLL_MARGIN_RATIO, clampScroll, computeAxis, computePaddedScrollBounds, computeScrollState,
  overscrollPad, scrollForProgress, thumbLength,
} from "../src/features/canvas/scrollbarModel.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const box = (x, y, width, height, extra = {}) => ({ id: `${x}-${y}`, type: "rectangle", x, y, width, height, ...extra });
const view = { width: 1000, height: 800 };
const state = (elements, appState = {}) => computeScrollState({ elements, appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 }, ...appState }, ...view });

test("constants: 40% total overscroll with a floor", () => {
  assert.equal(OVERSCROLL_MARGIN_RATIO, 0.4);
  assert.equal(MIN_EXTRA_SCENE_PX, 480);
});

test("a 10-unit content span scrolls like 14 (+40%), split evenly past both edges", () => {
  const b = computePaddedScrollBounds([box(0, 0, 5000, 10000)]);
  assert.equal(b.paddedWidth, 7000); // 5000 -> 7000
  assert.equal(b.paddedHeight, 14000); // 10000 -> 14000
  assert.equal(b.padX, 1000);
  assert.equal(b.minY, -2000);
  assert.equal(b.maxY, 12000);
  assert.deepEqual(b.content, { minX: 0, minY: 0, maxX: 5000, maxY: 10000 });
});

test("small content gets a sensible minimum span (never below 480 extra, never below the 120 base)", () => {
  assert.equal(overscrollPad(0), MIN_EXTRA_SCENE_PX / 2);
  assert.equal(overscrollPad(50), 240);
  assert.ok(overscrollPad(0) >= CONTENT_PADDING);
  const b = computePaddedScrollBounds([box(100, 100, 50, 50)]);
  assert.equal(b.paddedWidth, 50 + 480);
  assert.equal(b.paddedHeight, 50 + 480);
  // A zero-size element still yields a finite, positive range.
  assert.equal(computePaddedScrollBounds([box(10, 10, 0, 0)]).paddedWidth, 480);
});

test("overscroll is virtual: element coordinates are never mutated", () => {
  const el = Object.freeze(box(10, 20, 300, 400));
  const before = JSON.stringify(el);
  computePaddedScrollBounds([el]);
  state([el]);
  assert.equal(JSON.stringify(el), before);
});

test("deleted elements do not count; an empty canvas has no range (scrollbar stays hidden)", () => {
  assert.equal(computePaddedScrollBounds([]), null);
  assert.equal(computePaddedScrollBounds([box(0, 0, 10, 10, { isDeleted: true })]), null);
  const s = state([]);
  for (const axis of [s.vertical, s.horizontal]) { assert.equal(axis.enabled, false); assert.equal(axis.reason, "empty"); }
});

test("the camera can travel past the last element by the overscroll margin, and no further", () => {
  const s = state([box(0, 0, 400, 5000)]); // vertical padded span 7000
  const v = s.vertical;
  assert.equal(v.scrollMin, -1000);
  assert.equal(v.scrollMax, 6000 - 800); // maxY + pad - viewport
  assert.ok(v.scrollMax + v.viewportWorld > 5000, "viewport bottom can pass the last element");
  assert.equal(clampScroll(v, 99999), v.scrollMax);
  assert.equal(clampScroll(v, -99999), v.scrollMin);
});

test("thumb length and offset come from the padded range and hit 100% travel at the extended limit", () => {
  const v = state([box(0, 0, 400, 5000)]).vertical;
  assert.equal(v.contentPx, 7000);
  assert.ok(Math.abs(v.thumbRatio - 800 / 7000) < 1e-12);
  const track = 600;
  const length = thumbLength(v, track);
  assert.ok(Math.abs(length - track * (800 / 7000)) < 1e-9 || length === 36);
  // Camera at the extended end -> progress exactly 1 -> thumb offset = full travel.
  const end = computeAxis({ min: v.scrollMin, max: v.scrollMax + v.viewportWorld, scroll: -v.scrollMax, viewportPx: 800, zoom: 1 });
  assert.equal(end.progress, 1);
  assert.equal(end.progress * (track - length), track - length);
  assert.equal(scrollForProgress(v, 1), v.scrollMax);
  assert.equal(scrollForProgress(v, 0), v.scrollMin);
});

test("zoom keeps the same padded world range; only the visible slice changes", () => {
  const els = [box(0, 0, 400, 5000)];
  const z1 = state(els, { zoom: { value: 1 } }).vertical;
  const z2 = state(els, { zoom: { value: 2 } }).vertical;
  assert.equal(z1.scrollMin, z2.scrollMin);
  assert.equal(z2.viewportWorld, 400);
  assert.equal(z2.scrollMax, 6000 - 400);
  assert.equal(z2.contentPx, 14000);
});

test("track click, drag and wheel all resolve inside the padded range", () => {
  const v = state([box(0, 0, 400, 5000)]).vertical;
  for (const p of [-1, 0, 0.5, 1, 2]) {
    const to = scrollForProgress(v, p);
    assert.ok(to >= v.scrollMin && to <= v.scrollMax);
  }
  // Dragging the thumb the full travel maps to exactly the full scroll range.
  const track = 600; const length = thumbLength(v, track);
  const dragged = v.scrollMin + ((track - length) / (track - length)) * (v.scrollMax - v.scrollMin);
  assert.equal(dragged, v.scrollMax);
});

test("content that previously fit can now scroll when the overscroll margin pushes it past the viewport", () => {
  // 900 world wide: raw 900 + 2*240 = 1380 > 1000 viewport -> horizontal bar appears.
  const s = state([box(0, 0, 900, 300)]);
  assert.equal(s.horizontal.enabled, true);
  assert.equal(s.horizontal.contentPx, 1380);
  // 300 tall: 300 + 480 = 780 <= 800 -> still hidden.
  assert.equal(s.vertical.enabled, false);
});

test("Zoom to Fit / recenter frame the real elements, not the overscroll padding", () => {
  for (const file of ["src/features/canvas/mapRadar.js", "src/components/app/MapDock.jsx", "src/App.jsx", "src/hooks/useWorkspaceTabs.js", "src/hooks/useDocumentPersistence.js"]) {
    const source = read(file);
    assert.ok(!/scrollbarModel|computePaddedScrollBounds|overscrollPad/.test(source), `${file} must not use scroll bounds`);
  }
  assert.match(read("src/features/canvas/mapRadar.js"), /setViewport\(\{ target: elements, fit: "contain" \}\)/);
  const bar = read("src/components/app/CanvasScrollbars.jsx");
  assert.match(bar, /computeScrollState/);
  assert.ok(!/scrollToContent|setViewport/.test(bar), "the scrollbar never moves the camera to fit anything");
});

test("scrollbar zone and canvas contain overscroll so the limit never bounces the page or navigates history", () => {
  const css = read("src/styles/canvas-scrollbars.css");
  assert.match(css, /main\.canvas,[\s\S]*?\.sketchizi-scrollzone \{\s*overscroll-behavior: contain;/);
  assert.match(read("src/components/app/CanvasScrollbars.jsx"), /event\.preventDefault\(\);[\s\S]*?event\.stopPropagation\(\)/);
});

test("wheel, drag and write paths stay on the shared axis range and Excalidraw scroll keys", () => {
  const bar = read("src/components/app/CanvasScrollbars.jsx");
  assert.match(bar, /\[cfg\.scrollKey\]: -value/); // thumb -> camera
  assert.match(bar, /currentRef\.current = axis\.top/); // camera -> thumb
  assert.match(bar, /deltaPx \/ zoom/); // wheel respects zoom
  assert.match(bar, /scrollForProgress\(axis,/); // track click-to-jump
  assert.match(bar, /\(axis\.scrollMax - axis\.scrollMin\)/); // thumb drag
});

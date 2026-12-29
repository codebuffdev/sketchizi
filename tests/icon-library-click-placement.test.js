import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getVisibleCanvasRect, nextFreeSpot } from "../src/features/icon-library/clickPlacement.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const canvas = { left: 0, right: 1200, top: 0, bottom: 800 };
const panel = (rect) => getVisibleCanvasRect(canvas, { left: 0, top: 50, bottom: 790, ...rect });
const size = { width: 136, height: 92 };
const view = { x: 0, y: 0, width: 1000, height: 600 };

/** Clicks `count` times like the inserter does. */
function clicks(count, { area = view, obstacles = [] } = {}) {
  const placed = [];
  let previous = null;
  for (let i = 0; i < count; i += 1) {
    const { x, y, rowX } = nextFreeSpot({ size, view: area, obstacles: [...obstacles, ...placed], previous });
    placed.push({ x, y, ...size });
    previous = { box: placed.at(-1), rowX };
  }
  return placed;
}
const overlap = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

test("the visible canvas is what the open library does not cover", () => {
  assert.deepEqual(panel({ left: 76, right: 412 }), { ...canvas, left: 412 });
  assert.deepEqual(panel({ right: 1200, top: 400, bottom: 800 }), { ...canvas, bottom: 400 }, "a sheet from the bottom");
  assert.deepEqual(getVisibleCanvasRect(canvas, null), canvas);
  assert.deepEqual(panel({ left: -400, right: 0 }), canvas);
  assert.deepEqual(panel({ right: 1150, top: 20 }), canvas, "almost nothing left: the whole canvas");
});

test("the first icon lands in the middle, the next ones beside it, then in rows below", () => {
  const icons = clicks(6);
  assert.deepEqual([icons[0].x, icons[0].y], [432, 254]);
  assert.deepEqual(icons.map((icon) => icon.x - 432), [0, 160, 320, 0, 160, 320]);
  assert.deepEqual(icons.map((icon) => icon.y - 254), [0, 0, 0, 116, 116, 116]);
});

test("icons never land on each other or on the drawing", () => {
  const wall = { x: 600, y: 200, width: 120, height: 300 };
  const icons = clicks(9, { obstacles: [wall] });
  const all = [wall, ...icons];
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => assert.ok(!overlap(a, b))));
});

test("inside a big box is a fine place", () => {
  const region = { x: 100, y: 50, width: 800, height: 500 };
  assert.deepEqual(clicks(1, { obstacles: [region] })[0].x, 432);
});

test("on a phone two icons fit beside each other", () => {
  const [a, b] = clicks(2, { area: { x: 0, y: 0, width: 390, height: 300 } });
  assert.equal(a.y, b.y);
  assert.ok(a.x >= 0 && b.x + b.width <= 390);
});

test("a click after the canvas moved away starts in the middle again", () => {
  const far = { box: { x: 5000, y: 5000, ...size }, rowX: 5000 };
  assert.equal(nextFreeSpot({ size, view, previous: far }).x, 432);
});

test("dragging keeps the pointer position; clicks find a place when the artwork has arrived", () => {
  const hook = read("src/features/icon-library/useIconInsertion.js");
  assert.match(hook, /insertIcon\(icon, upEvent\.clientX, upEvent\.clientY\)/);
  assert.match(hook, /addIconToCanvas\(icon, undefined, undefined, \{ onInserted: announce, onFailed: reportFailure \}\)/);
  assert.match(hook, /showToast\?\.\(`Added \$\{icon\.name/);
  assert.match(hook, /showToast\?\.\(`Could not load \$\{icon\.name/);
  assert.match(read("src/features/icon-library/iconInsertionService.js"), /captureUpdate: CaptureUpdateAction\.IMMEDIATELY/);
});

test("closing the Icon Library clears search and opening focuses the input", () => {
  const app = read("src/App.jsx");
  assert.match(app, /if \(!libraryOpen\) \{\s*setSearch\(""\);/);
  assert.match(app, /searchRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
});

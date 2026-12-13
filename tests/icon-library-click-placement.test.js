import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CLICK_STAGGER_STEP,
  CLICK_STAGGER_WRAP,
  getUnobstructedCanvasCenter,
  makeViewportKey,
  nextClickStagger,
} from "../src/features/icon-library/clickPlacement.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const canvas = { left: 0, right: 1200, top: 0, bottom: 800 };

test("click placement centres on the canvas area right of the open Icon Library drawer", () => {
  const panel = { left: 0, right: 400, width: 400 };
  assert.deepEqual(getUnobstructedCanvasCenter(canvas, panel), { x: 800, y: 400 });
});

test("closed / offscreen / zero-width drawers do not shift the centre", () => {
  assert.deepEqual(getUnobstructedCanvasCenter(canvas, null), { x: 600, y: 400 });
  assert.deepEqual(getUnobstructedCanvasCenter(canvas, { left: -400, right: 0, width: 400 }), { x: 600, y: 400 });
  assert.deepEqual(getUnobstructedCanvasCenter(canvas, { left: 0, right: 0, width: 0 }), { x: 600, y: 400 });
});

test("a drawer that leaves almost no canvas falls back to the full canvas centre", () => {
  assert.deepEqual(getUnobstructedCanvasCenter(canvas, { left: 0, right: 1150, width: 1150 }), { x: 600, y: 400 });
});

test("consecutive clicks stagger by 24px until the viewport moves, then restart", () => {
  const key = makeViewportKey({ scrollX: 10, scrollY: 20, zoom: { value: 2 } }, { x: 800, y: 400 });
  let tracker = { key: "", count: 0 };
  const offsets = [];
  for (let i = 0; i < 3; i += 1) {
    const next = nextClickStagger(tracker, key);
    tracker = next.state;
    offsets.push(next.offset);
  }
  assert.deepEqual(offsets, [0, CLICK_STAGGER_STEP, CLICK_STAGGER_STEP * 2]);
  const moved = makeViewportKey({ scrollX: 500, scrollY: 20, zoom: { value: 2 } }, { x: 800, y: 400 });
  assert.equal(nextClickStagger(tracker, moved).offset, 0);
});

test("stagger wraps so icons never walk off-screen", () => {
  let tracker = { key: "", count: 0 };
  let offset = 0;
  for (let i = 0; i <= CLICK_STAGGER_WRAP; i += 1) ({ state: tracker, offset } = nextClickStagger(tracker, "k"));
  assert.equal(offset, 0);
});

test("click path uses viewport-aware centre; drag/drop keeps exact pointer coordinates", () => {
  const hook = read("src/features/icon-library/useIconInsertion.js");
  assert.match(hook, /getUnobstructedCanvasCenter\(rect, panel/);
  assert.match(hook, /showToast\?\.\(`Added \$\{icon\.name/);
  assert.match(hook, /insertIcon\(icon, upEvent\.clientX, upEvent\.clientY, \{ exact: true \}\)/);
  assert.match(hook, /insertIcon\(JSON\.parse\(raw\), event\.clientX, event\.clientY\)/);
});

test("closing the Icon Library clears search and opening focuses the input", () => {
  const app = read("src/App.jsx");
  assert.match(app, /if \(!libraryOpen\) \{\s*setSearch\(""\);/);
  assert.match(app, /searchRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
});

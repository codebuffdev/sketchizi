import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { sceneToCanvasPixel, elementsNearViewport } from "../src/features/canvas/alignmentGuides.js";

test("scene-to-canvas coordinates use scroll and zoom without viewport-center offset", () => {
  assert.equal(sceneToCanvasPixel(10, -3, 2), 14);
  assert.equal(sceneToCanvasPixel(0, 11, 1.5), 16.5);
});

test("lines and gaps share one thin solid stroke", () => {
  const css = readFileSync(new URL("../src/styles/alignment-guides.css", import.meta.url), "utf8");
  const stroke = css.match(/\.sketchizi-alignment-guides path\s*\{([^}]*)\}/)?.[1];
  assert.ok(stroke, "the shared stroke must exist");
  assert.match(stroke, /stroke-width:\s*1;/);
  assert.doesNotMatch(stroke, /dasharray/);
  assert.doesNotMatch(css, /path\[data-guide-kind=/, "kinds must not override the shared look");
});

test("guides only consider the selection and elements in or near the view", async () => {
  const { elementsNearViewport } = await import("../src/features/canvas/alignmentGuides.js");
  const el = (id, x, y) => ({ id, x, y, width: 100, height: 50 });
  const scene = [el("in", 100, 100), el("near", 1500, 100), el("far", 9000, 9000), el("sel", 20000, 20000)];
  const appState = { width: 1000, height: 800, zoom: { value: 1 }, scrollX: 0, scrollY: 0 };
  const ids = elementsNearViewport(scene, appState, new Set(["sel"])).map((e) => e.id);
  assert.deepEqual(ids, ["in", "near", "sel"]);
  // Zoomed out 4x the view covers 4x the scene: the far element at 9000 is still outside (view+margin ends at 8000).
  assert.deepEqual(elementsNearViewport(scene, { ...appState, zoom: { value: 0.25 } }, new Set()).map((e) => e.id), ["in", "near"]);
  // No viewport size known yet: nothing is filtered.
  assert.equal(elementsNearViewport(scene, {}, new Set()).length, 4);
});

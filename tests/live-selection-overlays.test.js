import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getLiveSelectedElements, getDisplayedCanvasBackground } from "../src/features/canvas/liveSelection.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const rect = (patch = {}) => ({ id: "r1", type: "rectangle", x: 100, y: 50, width: 652, height: 318, angle: 0, isDeleted: false, ...patch });
const apiWith = (elements, selectedElementIds = { r1: true }, extra = {}) => ({
  getAppState: () => ({ selectedElementIds, ...extra }),
  getSceneElements: () => elements,
});

test("live selection reads the element as it is in the scene now, not the stale snapshot", () => {
  const stale = [rect({ x: 100 })];
  const api = apiWith([rect({ x: 530 })]); // moved 430px since the snapshot was taken
  const live = getLiveSelectedElements(api, stale);
  assert.equal(live.length, 1);
  assert.equal(live[0].x, 530);
});

test("live selection ignores deselected, deleted and unknown ids, and falls back only without an API", () => {
  const api = apiWith([rect(), rect({ id: "gone", isDeleted: true })], { r1: false, gone: true, missing: true });
  assert.deepEqual(getLiveSelectedElements(api, [rect()]), []);
  const snapshot = [rect()];
  assert.equal(getLiveSelectedElements(null, snapshot), snapshot);
  assert.equal(getLiveSelectedElements({ getAppState: () => null }, snapshot), snapshot);
});

test("the label backing matches the colour Excalidraw actually shows", () => {
  assert.equal(getDisplayedCanvasBackground({ viewBackgroundColor: "#ffffff", theme: "light" }), "#ffffff");
  // white through invert(93%) hue-rotate(180deg) is Excalidraw's #121212 dark canvas
  assert.equal(getDisplayedCanvasBackground({ viewBackgroundColor: "#ffffff", theme: "dark" }), "#121212");
  assert.equal(getDisplayedCanvasBackground({ viewBackgroundColor: "#fff", theme: "dark" }), "#121212");
  assert.equal(getDisplayedCanvasBackground({ viewBackgroundColor: "transparent", theme: "dark" }), null);
  assert.equal(getDisplayedCanvasBackground({}), null);
});

test("the sizes use the live selection, the grid the live scene", () => {
  const measurements = read("src/components/app/ShapeMeasurements.jsx");
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.match(measurements, /getSelectedShapeBounds\(getLiveSelectedElements\(api, selectedElements\)\)/);
  assert.doesNotMatch(measurements, /#12181c/, "hard-coded backing colour did not match the dark canvas");
  assert.match(canvas, /api\?\.getSceneElements\?\.\(\) \|\| savedSketch\?\.elements \|\| \[\]\), state\.newElement, state\.editingTextElement\]/, "the grid follows the live scene");
});

test("while the pointer is down (drag / resize) both overlays follow Excalidraw's change stream, not React re-renders", () => {
  const measurements = read("src/components/app/ShapeMeasurements.jsx");
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.match(measurements, /api\.onChange\(/);
  assert.match(measurements, /requestAnimationFrame\(\(\) => \{ frame = 0; setLiveTick/);
  assert.match(measurements, /newElement\?\.type === "freedraw"\) return;/, "freehand ink must not pay for label updates");
  assert.match(measurements, /unsubscribe\?\.\(\)/);
  assert.match(canvas, /unsubscribeScene = api\.onChange\(/);
  assert.match(canvas, /if \(appState\?\.newElement \|\| Object\.keys\(ids\)\.some\(\(id\) => ids\[id\]\)\) schedulePaint\(\);/);
  assert.match(canvas, /unsubscribeScene\?\.\(\);\n\s*root\.removeEventListener\("pointerdown"/);
});

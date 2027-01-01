import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fitToContent } from "../src/features/canvas/mapRadar.js";
import { hasSavedView, showElements, showOpenedDrawing } from "../src/features/canvas/showElements.js";

const shape = (id) => ({ id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0 });
const fakeApi = () => { const calls = []; return { calls, setViewport: (options) => calls.push(options), getSceneElements: () => [], updateScene() {} }; };

test("what was just added is brought into view", () => {
  const api = fakeApi();
  assert.equal(showElements(api, [shape("a"), { ...shape("b"), isDeleted: true }, { ...shape("c"), angle: undefined }]), true);
  assert.deepEqual(api.calls[0].target, [shape("a")], "not the deleted one, nor one that would break the view");
  assert.equal(api.calls[0].fit, "scale-down", "never zooms in past 100%");
  showElements(api, [0, 0, 100, 100], { keepZoom: true, animate: false });
  assert.deepEqual([api.calls[1].target, api.calls[1].fit, api.calls[1].animation], [[0, 0, 100, 100], "none", false]);
});

test("nothing to show leaves the view alone", () => {
  const api = fakeApi();
  assert.equal(showElements(api, []), false);
  assert.equal(showElements(api, [{ isDeleted: true }]), false);
  assert.equal(showElements(null, [shape("a")]), false);
  assert.equal(api.calls.length, 0);
});

test("an opened drawing is shown once the editor has its first scene, which would undo it before", () => {
  const api = fakeApi(); let ready;
  api.onEvent = (name, callback) => { assert.equal(name, "editor:initialize"); ready = callback; };
  showOpenedDrawing(api, [shape("a")]);
  assert.equal(api.calls.length, 0);
  ready();
  assert.deepEqual([api.calls.length, api.calls[0].animation], [1, false]);
});

test("a saved view is recognised, also one at the origin", () => {
  assert.equal(hasSavedView({ scrollX: 0, scrollY: 0, zoom: { value: 1 } }), true);
  assert.equal(hasSavedView({ scrollX: 5 }), false);
  assert.equal(hasSavedView(undefined), false);
});

test("no code relies on the editor's removed scrollToContent alone", () => {
  const root = new URL("../src/", import.meta.url);
  for (const file of readdirSync(root, { recursive: true }).filter((name) => /\.(jsx?|tsx?)$/.test(name))) {
    const source = readFileSync(new URL(file.replaceAll("\\", "/"), root), "utf8");
    if (/api\.scrollToContent/.test(source)) assert.match(source, /setViewport/, file);
  }
});

test("a canvas that runs under the floating bar keeps what it shows clear of it; one below the bar needs no room", () => {
  globalThis.document = { documentElement: {} };
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => ({ "--bar-top": "8px", "--bar-h": " 36px" })[name] || "" });
  try {
    const at = (offsetTop) => ({ ...fakeApi(), getAppState: () => ({ offsetTop }), getSceneElements: () => [shape("a")] });
    const under = at(0), below = at(44);
    showElements(under, [shape("a")]); showElements(below, [shape("a")]);
    assert.deepEqual([under.calls[0].offsets.top, below.calls[0].offsets.top], [116, 72]);
    fitToContent(under); fitToContent(below);
    assert.deepEqual([under.calls[1].offsets, below.calls[1].offsets], [{ top: 68 }, undefined]);
  } finally { delete globalThis.document; delete globalThis.getComputedStyle; }
});

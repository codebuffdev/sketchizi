import test from "node:test";
import assert from "node:assert/strict";
import { createCopyPlacer } from "../src/features/canvas/duplicateBeside.js";
import { panForScroll } from "../src/features/canvas/caretPan.js";
import { wantsHint } from "../src/features/canvas/writeHint.js";

const box = (id, x = 100, y = 100, over = {}) => ({ id, type: "rectangle", x, y, width: 100, height: 60, ...over });
const view = (ids, over = {}) => ({ width: 1366, height: 768, scrollX: 0, scrollY: 0, zoom: { value: 1 }, cursorButton: "up", selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])), ...over });
// What the editor does on Ctrl+D: the copies 10 px down and right.
const copy = (elements, ids, suffix) => [...elements, ...elements.filter((el) => ids.includes(el.id) || ids.includes(el.containerId)).map((el) => ({ ...el, id: el.id + suffix, x: el.x + 10, y: el.y + 10 }))];
const at = (elements, id) => { const el = elements.find((item) => item.id === id); return [el.x, el.y]; };

test("a copy goes beside the original, past what stands there", () => {
  const scene = [box("a"), box("b", 230, 110)];
  assert.deepEqual(at(createCopyPlacer()(copy([scene[0]], ["a"], "2"), [scene[0]], view(["a"])), "a2"), [240, 100]);
  assert.deepEqual(at(createCopyPlacer()(copy(scene, ["a"], "2"), scene, view(["a"])), "a2"), [380, 100]);
});

test("a copy that was moved and is copied again repeats that step", () => {
  const place = createCopyPlacer(), first = [box("a")];
  let scene = place(copy(first, ["a"], "2"), first, view(["a"]));
  scene = scene.map((el) => (el.id === "a2" ? { ...el, x: 130, y: 250 } : el));
  scene = place(copy(scene, ["a2"], "3"), scene, view(["a2"]));
  assert.deepEqual(at(scene, "a23"), [160, 400]);
});

test("the label comes along, and the copy stays in sight and in its frame", () => {
  const withText = [box("a"), { id: "t", type: "text", containerId: "a", x: 120, y: 115, width: 40, height: 25 }];
  assert.deepEqual(at(createCopyPlacer()(copy(withText, ["a"], "2"), withText, view(["a"])), "t2"), [260, 115]);
  const right = [box("a", 1240, 100)];
  assert.deepEqual(at(createCopyPlacer()(copy(right, ["a"], "2"), right, view(["a"])), "a2"), [1240, 200]);
  const framed = [{ id: "f", type: "frame", x: 80, y: 80, width: 180, height: 300 }, box("a", 100, 100, { frameId: "f" })];
  assert.deepEqual(at(createCopyPlacer()(copy(framed, ["a"], "2"), framed, view(["a"])), "a2"), [100, 200]);
});

test("a copy made by dragging with Alt stays where the hand puts it", () => {
  const scene = [box("a")], next = copy(scene, ["a"], "2");
  assert.equal(createCopyPlacer()(next, scene, view(["a"], { cursorButton: "down" })), next);
});

test("writing past an edge moves the canvas by that much and a bit more", () => {
  assert.deepEqual(panForScroll(140, 0), { x: 188, y: 0 });
  assert.deepEqual(panForScroll(0, 30), { x: 0, y: 126 });
});

test("the writing hint is only for an empty shape that is big enough", () => {
  const shape = box("a", 0, 0, { width: 170, height: 90 });
  assert.equal(wantsHint(shape, 1), true);
  assert.equal(wantsHint(shape, 0.5), false);
  assert.equal(wantsHint({ ...shape, boundElements: [{ type: "text", id: "t" }] }, 1), false);
  assert.equal(wantsHint({ ...shape, customData: { isNote: true } }, 1), false);
});

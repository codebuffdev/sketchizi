import test from "node:test";
import assert from "node:assert/strict";
import { getContainerIdOf } from "../src/features/canvas/containerAutoExpand/containerFit.js";
import { getShapeCornerRadius, isConnectableShape } from "../src/features/canvas/connectorBinding.js";
import { NOTE_COLORS } from "../src/features/canvas/presetShapes.js";
import { buildNextNote, handleStickyNoteRapidFlow, scrollToShow, withoutNoteDates } from "../src/features/canvas/stickyNoteFlow.js";
import { resolveActiveChild } from "../src/components/app/primaryDockModel.js";

const note = (id, x, y, more = {}) => ({ id, type: "stickynote", x, y, width: 200, height: 200, baseHeight: 200, backgroundColor: NOTE_COLORS[0][0], roundness: { type: 3 }, created: null, customData: { isNote: true }, ...more });

test("the next note goes to the first free place, at its own size", () => {
  const elements = [note("a", 0, 0, { height: 340 }), note("b", 224, 0)];
  let added = null;
  const api = { getAppState: () => ({ selectedElementIds: { a: true } }), getSceneElements: () => elements, updateScene: (scene) => { added = scene.elements.at(-1); } };
  const press = (key, shiftKey = false) => { added = null; handleStickyNoteRapidFlow({ key, shiftKey, preventDefault() {}, stopPropagation() {}, target: { tagName: "CANVAS" } }, api); return [added.x, added.y, added.height]; };
  assert.deepEqual(press("Tab"), [448, 0, 200], "b is in the way, and the text that made a taller is not copied");
  assert.deepEqual(press("Tab", true), [-224, 0, 200]);
  assert.deepEqual(press("Enter"), [0, 364, 200]);
});

test("a new note off screen is brought into view, by no more than needed", () => {
  const view = { scrollX: 0, scrollY: 0, width: 1000, height: 800, zoom: { value: 1 } };
  assert.deepEqual(scrollToShow(note("a", 300, 300), view), {});
  assert.deepEqual(scrollToShow(note("a", -100, 300), view), { scrollX: 184, scrollY: 0 });
  assert.deepEqual(scrollToShow(note("a", 900, 700), view), { scrollX: -124, scrollY: -184 });
  assert.deepEqual(scrollToShow(note("a", 900, 300), { ...view, zoom: { value: 0.5 } }), {}, "zoomed out it is in view");
  assert.deepEqual(scrollToShow(note("a", 100, 300, { width: 5000 }), view), { scrollX: -16, scrollY: 0 }, "too wide: its start stays visible");
});

test("Sketchizi's notes carry no date; a note from Excalidraw keeps its own", () => {
  const theirs = note("x", 0, 0, { created: 5, customData: undefined }), undated = [note("a", 0, 0), theirs];
  assert.equal(withoutNoteDates(undated), undated, "nothing to change");
  assert.deepEqual(withoutNoteDates([note("a", 0, 0, { created: 7 }), theirs]).map((item) => item.created), [null, 5]);
  assert.equal(buildNextNote(note("a", 0, 0), { x: 1, y: 1 }).created, null);
});

test("arrows attach to a note and the dock shows its tool", () => {
  assert.equal(isConnectableShape(note("a", 0, 0)), true);
  assert.equal(getShapeCornerRadius(note("a", 0, 0)), 8);
  assert.equal(resolveActiveChild({ activeToolType: "selection", selectedType: "stickynote" }).id, "sticky-note");
});

test("the text of an older note, a rectangle, no longer stretches it", () => {
  const label = { id: "t", type: "text", containerId: "old", text: "long" }, old = { id: "old", type: "rectangle", boundElements: [{ id: "t", type: "text" }], customData: { isNote: true } };
  const all = new Map([[label.id, label], [old.id, old]]);
  assert.deepEqual([getContainerIdOf(label, all), getContainerIdOf(old, all)], [null, null]);
  all.set("old", { ...old, customData: undefined });
  assert.equal(getContainerIdOf(label, all), "old");
});

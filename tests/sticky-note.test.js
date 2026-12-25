import test from "node:test";
import assert from "node:assert/strict";
import { getContainerIdOf } from "../src/features/canvas/containerAutoExpand/containerFit.js";
import { getShapeCornerRadius, isConnectableShape } from "../src/features/canvas/connectorBinding.js";
import { getShapePorts } from "../src/features/canvas/arrowRouting.js";
import { layoutNote, noteInk } from "../src/features/canvas/note/noteLayout.js";
import { NOTE_COLORS, NOTE_DATA_KEY, NOTE_SIZE, hitTestNote, isPaperNote, normalizeNote, noteFileId, noteKeyEdit, noteToText, paperColor, readNote, toggleCheck, withoutEmptyEnd } from "../src/features/canvas/note/noteModel.js";
import { buildDiagramModel } from "../src/features/export/markdownExport.js";
import { handleStickyNoteRapidFlow, scrollToShow, withoutNoteDates } from "../src/features/canvas/stickyNoteFlow.js";
import { resolveActiveChild } from "../src/components/app/primaryDockModel.js";

const note = (id, x, y, more = {}) => ({ id, type: "stickynote", x, y, width: 200, height: 200, baseHeight: 200, backgroundColor: NOTE_COLORS[0][0], roundness: { type: 3 }, created: null, customData: { isNote: true }, ...more });

const paper = (id, x, y, data = {}, more = {}) => { const note = normalizeNote(data); return { id, type: "image", x, y, width: note.width, height: note.height, angle: 0, backgroundColor: note.color, customData: { isNote: true, [NOTE_DATA_KEY]: note }, ...more }; };

test("the next note goes to the first free place, at its own size and in the same colour", () => {
  const press = (elements, key, shiftKey = false) => {
    let added = null;
    const api = { getAppState: () => ({ selectedElementIds: { a: true } }), getSceneElements: () => elements, updateScene() {} };
    handleStickyNoteRapidFlow({ key, shiftKey, preventDefault() {}, stopPropagation() {}, target: { tagName: "CANVAS" } }, api, (box) => { added = box; });
    return [added.x, added.y, added.width, added.height, added.color];
  };
  const notes = [paper("a", 0, 0, { color: "#fbdde6" }, { height: 500 }), paper("b", 330, 0)];
  assert.deepEqual(press(notes, "Tab"), [660, 0, 316, 326, "#fbdde6"], "b is in the way, and the text that made a longer is not copied");
  assert.deepEqual(press(notes, "Tab", true), [-330, 0, 316, 326, "#fbdde6"]);
  assert.deepEqual(press(notes, "Enter"), [0, 514, 316, 326, "#fbdde6"]);
  assert.deepEqual(press([note("a", 0, 0)], "Tab"), [224, 0, NOTE_SIZE.width, NOTE_SIZE.height, NOTE_COLORS[0][0]], "an older note is followed by a new one");
});

test("whatever a file holds, a note can be drawn", () => {
  const read = normalizeNote({ title: "a\nb", tag: " plan ", text: null, color: "red", width: 5, height: 1e9 });
  assert.deepEqual([read.title, read.tag, read.text, read.color, read.width, read.height], ["a b", "#plan", "", NOTE_COLORS[0][0], 176, 2000]);
  assert.deepEqual([paperColor("#FFDF6B"), paperColor("#a5d8ff"), paperColor("#123456")], [NOTE_COLORS[0][0], NOTE_COLORS[3][0], "#123456"], "the colours before these have a paper version");
  assert.notEqual(noteInk("#123456").text, noteInk("#f1f3cd").text, "dark paper gets light ink");
  assert.equal(readNote(paper("a", 0, 0, {}, { isDeleted: true })), null);
  assert.notEqual(noteFileId({ text: "a" }), noteFileId({ text: "b" }));
});

test("keys make lists, checklists and numbers, and end them", () => {
  const type = (value, key) => { const edit = noteKeyEdit(value, value.length, key); return edit && value.slice(0, edit.start) + edit.text; };
  assert.equal(type("-", " "), "• ");
  assert.equal(type("• -", " "), "• ", "a dash typed out of habit is no second bullet");
  assert.equal(type("• []", " "), "☐ ");
  assert.equal(type("a -", " "), null);
  assert.equal(type("• one", "Enter"), "• one\n• ");
  assert.equal(type("☑ one", "Enter"), "☑ one\n☐ ");
  assert.equal(type("9. nine", "Enter"), "9. nine\n10. ");
  assert.equal(type("• one\n• ", "Enter"), "• one\n");
  assert.equal(type("• one\n• ", "Backspace"), "• one\n");
  assert.equal(type("plain", "Enter"), null);
  assert.equal(withoutEmptyEnd("• one\n• \n\n"), "• one");
  assert.equal(withoutEmptyEnd("• "), "");
  assert.equal(toggleCheck("☐ a\n☐ b", 1), "☐ a\n☑ b");
});

test("the paper is ruled to its foot and gets longer for a long text", () => {
  const measure = (text) => text.length * 8;
  const short = layoutNote(normalizeNote({ title: "T", tag: "x", date: "Dec 2026", text: "• one" }), { measure });
  assert.deepEqual([short.height, short.body.rows], [326, 5]);
  const long = layoutNote(normalizeNote({ title: "T", text: "• one two three four five six seven eight\n".repeat(9) }), { measure });
  assert.ok(long.height > 326 && long.body.rows >= long.body.lines.length);
  assert.ok(long.body.lines[1].x > 0 && !long.body.lines[1].marker, "a wrapped item continues under its text");
  const blank = normalizeNote({});
  assert.ok(layoutNote(blank, { measure }).body.y < layoutNote(blank, { measure, editing: true }).body.y, "no title: no gap for it");
});

test("arrows touch the paper, not the margin around it; words of a note reach exports", () => {
  const item = paper("a", 100, 100, { title: "Plan", tag: "todo", text: "• one\n☐ two" });
  assert.ok(isPaperNote(item) && isConnectableShape(item));
  assert.deepEqual(getShapePorts(item).map(({ x, y }) => [x, y]), [[258, 113], [408, 263], [258, 413], [108, 263]]);
  assert.equal(noteToText(readNote(item)), "Plan\n#todo\n• one\n☐ two");
  assert.equal(hitTestNote([item], { x: 110, y: 110 })?.id, "a");
  assert.equal(hitTestNote([{ ...item, angle: Math.PI / 4 }], { x: 105, y: 105 }), null, "a turned note is hit where it is");
  assert.deepEqual(buildDiagramModel({ elements: [item] }).nodes.map(({ label, kind, detail }) => [label, kind, detail]), [["Plan", "Note", "#todo; • one; ☐ two"]]);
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

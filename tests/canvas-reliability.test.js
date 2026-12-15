import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isNudgeKeyDown, nudgedElementIds, withFreshCopies } from "../src/features/canvas/nudgeHistory.js";
import { inertAttr } from "../src/utils/inertAttribute.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const inCanvas = { tagName: "DIV", closest: (sel) => (sel === ".excalidraw" ? {} : null) };
const outside = { tagName: "BUTTON", closest: () => null };
const arrow = (extra = {}) => ({ key: "ArrowRight", defaultPrevented: true, target: inCanvas, ...extra });
const selected = { selectedElementIds: { a: true } };

test("nudge history: only arrow presses Excalidraw handled on a selection in the canvas", () => {
  assert.equal(isNudgeKeyDown(arrow(), selected), true);
  assert.equal(isNudgeKeyDown(arrow({ key: "a" }), selected), false);
  assert.equal(isNudgeKeyDown(arrow({ defaultPrevented: false }), selected), false);
  assert.equal(isNudgeKeyDown(arrow({ ctrlKey: true }), selected), false);
  assert.equal(isNudgeKeyDown(arrow({ target: outside }), selected), false);
  assert.equal(isNudgeKeyDown(arrow({ target: { tagName: "TEXTAREA", closest: () => ({}) } }), selected), false);
  assert.equal(isNudgeKeyDown(arrow(), { selectedElementIds: {} }), false);
  assert.equal(isNudgeKeyDown(arrow(), { ...selected, editingTextElement: { id: "t" } }), false);
});

test("nudge history: moved set covers bound labels and arrows; copies are fresh objects with a new version", () => {
  const elements = [
    { id: "a", version: 3, boundElements: [{ id: "label", type: "text" }] },
    { id: "label", version: 2, containerId: "a" },
    { id: "wire", version: 5, startBinding: { elementId: "a" } },
    { id: "other", version: 1 },
  ];
  const ids = nudgedElementIds(elements, { a: true });
  assert.deepEqual([...ids].sort(), ["a", "label", "wire"]);
  const next = withFreshCopies(elements, ids);
  assert.notEqual(next[0], elements[0]);
  assert.equal(next[0].version, 4);
  assert.equal(next[3], elements[3], "untouched elements keep their identity");
});

test("nudge history is wired into the canvas", () => {
  assert.match(read("../src/components/app/SketchiziCanvas.jsx"), /attachNudgeHistory\(\(\) => apiRef\?\.current\)/);
});

test("inert renders under React 18 (empty string), and is omitted when false", () => {
  assert.equal(inertAttr(true), "");
  assert.equal(inertAttr(false), undefined);
  for (const file of ["../src/components/app/PrimaryDock.jsx", "../src/components/app/ToolOptionsDock.jsx"]) {
    assert.doesNotMatch(read(file), /\sinert=\{(?!inertAttr\()/, `${file} must pass inert through inertAttr()`);
  }
});

test("the dock's global Escape handler leaves Escape to an active text editor", () => {
  const source = read("../src/components/app/ToolOptionsDock.jsx");
  const start = source.indexOf("const handleEscapeToPrimaryDock");
  const handler = source.slice(start, source.indexOf('window.addEventListener("keydown", handleEscapeToPrimaryDock', start));
  assert.match(handler, /\[contenteditable='true'\]/);
  assert.match(handler, /target\?\.isContentEditable \|\| apiRef\?\.current\?\.getAppState\?\.\(\)\?\.editingTextElement/);
  // The guard must come before the handler swallows the event.
  assert.ok(handler.indexOf("editingTextElement") < handler.indexOf("event.stopImmediatePropagation"));
});

test("inserting a preset from the dock hands keyboard focus to the canvas", () => {
  const dock = read("../src/components/app/PrimaryDock.jsx");
  assert.match(dock, /child\.kind === "preset"[\s\S]{0,200}collapseDock\(false\)[\s\S]{0,120}focusVisibleCanvas\(\)/);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  FLOATING_TOOLBAR_ATTR, isInsideFloatingToolbar, isNativeTextControl, isToolbarFocusMove, isToolbarPointerEvent,
  restoreEditorFocus, shouldDeleteEmptyElement, shouldKeepEditorFocus,
} from "../src/features/canvas/spatialText/focusGuard.js";

// Minimal DOM-ish node: a parent chain with attributes and tag names.
function node(tag, attrs = {}, parent = null) {
  const n = { tagName: tag.toUpperCase(), attrs, parentElement: parent };
  n.closest = (selector) => {
    const parts = selector.split(",").map((s) => s.trim());
    for (let cur = n; cur; cur = cur.parentElement) {
      for (const part of parts) {
        const attr = /^\[([\w-]+)="([^"]*)"\]$/.exec(part);
        if (attr && cur.attrs[attr[1]] === attr[2]) return cur;
        const ce = /^\[contenteditable='true'\]$/.exec(part);
        if (ce && cur.attrs.contenteditable === "true") return cur;
        if (/^[a-z]+$/.test(part) && cur.tagName === part.toUpperCase()) return cur;
      }
    }
    return null;
  };
  return n;
}
const toolbar = node("div", { [FLOATING_TOOLBAR_ATTR]: "true" });
const button = node("button", {}, toolbar);
const dropdownItem = node("button", {}, node("div", { [FLOATING_TOOLBAR_ATTR]: "true" }, node("body")));
const input = node("input", {}, toolbar);
const canvas = node("canvas", {}, node("div"));

test("marker attribute is data-floating-toolbar", () => assert.equal(FLOATING_TOOLBAR_ATTR, "data-floating-toolbar"));

test("toolbar, its buttons and portaled dropdown items are inside the toolbar; canvas is not", () => {
  assert.equal(isInsideFloatingToolbar(toolbar), true);
  assert.equal(isInsideFloatingToolbar(button), true);
  assert.equal(isInsideFloatingToolbar(dropdownItem), true);
  assert.equal(isInsideFloatingToolbar(canvas), false);
  assert.equal(isInsideFloatingToolbar(null), false);
});

test("buttons keep editor focus (preventDefault) but real inputs keep native behaviour", () => {
  assert.equal(shouldKeepEditorFocus(button), true);
  assert.equal(shouldKeepEditorFocus(input), false);
  assert.equal(isNativeTextControl(input), true);
  assert.equal(shouldKeepEditorFocus(canvas), false);
});

test("a blur whose relatedTarget is in the toolbar, or a pointer event on it, is not a canvas blur", () => {
  assert.equal(isToolbarFocusMove({ relatedTarget: button }), true);
  assert.equal(isToolbarFocusMove({ relatedTarget: canvas }), false);
  assert.equal(isToolbarFocusMove({ relatedTarget: null }), false);
  assert.equal(isToolbarPointerEvent({ target: dropdownItem }), true);
  assert.equal(isToolbarPointerEvent({ target: canvas }), false);
});

test("empty new element: only a genuine commit deletes it, never a toolbar interaction", () => {
  assert.equal(shouldDeleteEmptyElement({ content: "", trigger: "toolbar" }), false);
  assert.equal(shouldDeleteEmptyElement({ content: "", trigger: "unknown" }), false);
  for (const trigger of ["escape", "mod-enter", "canvas-click", "blur"]) {
    assert.equal(shouldDeleteEmptyElement({ content: "  \n ", trigger }), true, trigger);
  }
});

test("non-empty or already-saved elements are never deleted by commit", () => {
  assert.equal(shouldDeleteEmptyElement({ content: "hi", trigger: "escape" }), false);
  assert.equal(shouldDeleteEmptyElement({ content: "", trigger: "escape", isNew: false }), false);
});

test("restoreEditorFocus focuses and restores the caret", () => {
  const calls = [];
  const editor = { focus: (o) => calls.push(["focus", o]), setSelectionRange: (a, b) => calls.push(["sel", a, b]) };
  assert.equal(restoreEditorFocus(editor, { start: 2, end: 4 }), true);
  assert.deepEqual(calls, [["focus", { preventScroll: true }], ["sel", 2, 4]]);
  assert.equal(restoreEditorFocus(null), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { COMMAND_IDS, FREEFORM_FONTS, clampStepper, controlCommandIds, getToolbarControls } from "../src/features/canvas/spatialText/toolbarModel.js";
import { clearSpatialSession, getSpatialSession, setSpatialSession, subscribeSpatialSession } from "../src/features/canvas/spatialText/spatialTextSession.js";

const ids = (variant, ctx) => controlCommandIds(getToolbarControls(variant, ctx));

test("Markdown toolbar: H1 H2 Body Bold Italic Inline-code bullet/checklist box-surface Duplicate Delete (and nothing else but block insert)", () => {
  assert.deepEqual(ids("markdown"), ["h1", "h2", "body", "bold", "italic", "code", "list", "checklist", "insert", "surface", "duplicate", "delete"]);
});

test("Sticky toolbar: font, size, B I U S, colour, align, bullet, duplicate, bring to front, delete", () => {
  assert.deepEqual(ids("sticky"), ["font-family", "font-size", "font-size-dec", "font-size-inc", "bold", "italic", "underline", "strike", "sticky-color", "align", "list", "duplicate", "bring-to-front", "delete"]);
});

test("Code toolbar: language, size -/value/+, line numbers, copy, duplicate, delete", () => {
  assert.deepEqual(ids("code"), ["language", "font-size", "font-size-dec", "font-size-inc", "line-numbers", "copy", "duplicate", "delete"]);
});

test("Freeform toolbar: font, size, align, ink, duplicate, front, delete, more", () => {
  assert.deepEqual(ids("text"), ["font-family", "font-size", "font-size-dec", "font-size-inc", "align", "ink", "duplicate", "bring-to-front", "delete", "more"]);
});

test("every control id maps to a real command (no decorative controls)", () => {
  for (const variant of ["markdown", "sticky", "code", "text"]) {
    for (const id of ids(variant)) assert.ok(COMMAND_IDS.includes(id), `${variant}:${id}`);
  }
  assert.deepEqual(getToolbarControls("shape"), []);
});

test("sticky colour swatches are exactly the four tints and show the active one; the code selector offers the five languages", () => {
  const sw = getToolbarControls("sticky", { stickyColor: "sky" }).find((c) => c.id === "sticky-color");
  assert.deepEqual(sw.options.map((o) => o.value), ["amber", "emerald", "sky", "slate"]);
  assert.equal(sw.value, "sky");
  const lang = getToolbarControls("code", { language: "java" }).find((c) => c.id === "language");
  assert.deepEqual(lang.options.map((o) => o.value), ["typescript", "java", "sql", "json", "bash"]);
  assert.equal(lang.text, "Java");
});

test("pressed state mirrors the caret formats; code toggles reflect state; copy shows feedback", () => {
  const md = getToolbarControls("markdown", { formats: { bold: true } });
  assert.equal(md.find((c) => c.id === "bold").pressed, true);
  assert.equal(md.find((c) => c.id === "italic").pressed, undefined);
  assert.equal(getToolbarControls("code", { showLineNumbers: true }).find((c) => c.id === "line-numbers").pressed, true);
  assert.equal(getToolbarControls("code", { copied: true }).find((c) => c.id === "copy").label, "Copied");
});

test("steppers carry the bounds the dispatcher clamps to", () => {
  const s = getToolbarControls("code", { fontSize: 14 }).find((c) => c.id === "font-size");
  assert.deepEqual([s.min, s.max, s.value], [10, 28, 14]);
  assert.equal(clampStepper(99, 10, 28), 28);
  assert.equal(clampStepper(1, 10, 28), 10);
  assert.ok(FREEFORM_FONTS.length >= 3);
});

test("destructive controls are flagged and keep their shortcuts in the label data", () => {
  const del = getToolbarControls("code").find((c) => c.id === "delete");
  assert.equal(del.danger, true);
  assert.equal(getToolbarControls("markdown").find((c) => c.id === "duplicate").shortcut, "Mod+D");
});

test("editing-session store: single slot, notifies, stale clear is ignored", () => {
  let n = 0;
  const off = subscribeSpatialSession(() => { n += 1; });
  const a = { id: "a" }; const b = { id: "b" };
  setSpatialSession(a);
  assert.equal(getSpatialSession(), a);
  setSpatialSession(b);
  clearSpatialSession(a);
  assert.equal(getSpatialSession(), b, "a stale editor cannot clear its successor");
  clearSpatialSession(b);
  assert.equal(getSpatialSession(), null);
  assert.equal(n, 3);
  setSpatialSession(null);
  assert.equal(n, 3, "no notification when nothing changed");
  off();
});

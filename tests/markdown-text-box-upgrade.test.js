import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MD_METRICS } from "../src/features/canvas/markdownBox/markdownBoxTheme.js";
import { BOX_PADDINGS, BOX_PRESETS, DEFAULT_BOX_STYLE, isDefaultBoxStyle, normalizeBoxStyle, resolveBoxStyle, sameBoxStyle } from "../src/features/canvas/markdownBox/markdownBoxStyle.js";
import { layoutMarkdownBox, drawMarkdownBox } from "../src/features/canvas/markdownBox/markdownBoxLayout.js";
import { markdownBoxFileId, normalizeMarkdownBoxData, reflowTargets, snapshotBoxWidths } from "../src/features/canvas/markdownBox/markdownBoxModel.js";
import { EXTRA_FORMAT_ACTIONS, FORMAT_SHORTCUTS, TOOLBAR_ACTIONS, applyToolbarAction } from "../src/features/canvas/markdownBox/markdownEditing.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const fakeCtx = () => ({ font: "", measureText: (text) => ({ width: text.length * 7 }) });
const box = (id, width, extra = {}) => ({ id, type: "image", width, height: 100, isDeleted: false, customData: { markdownBox: { source: "hi", width: 380, ...extra } } });

/* ------------------------------------------------------------------ Phase 2: card style */

test("default style reproduces the original metrics exactly", () => {
  for (const theme of ["light", "dark"]) {
    const r = resolveBoxStyle(null, theme);
    assert.equal(r.paddingX, MD_METRICS.paddingX);
    assert.equal(r.paddingY, MD_METRICS.paddingY);
    assert.equal(r.radius, MD_METRICS.radius);
    assert.equal(r.borderWidth, MD_METRICS.border);
    assert.equal(r.borderColor, "transparent");
  }
  assert.ok(isDefaultBoxStyle(undefined));
  assert.ok(isDefaultBoxStyle(DEFAULT_BOX_STYLE));
});

test("presets change fill/border and every preset keeps the same border inset", () => {
  const byId = Object.fromEntries(BOX_PRESETS.map((p) => [p.id, resolveBoxStyle({ preset: p.id }, "light")]));
  assert.equal(byId.plain.surface, "transparent");
  assert.equal(byId.plain.borderColor, "transparent");
  assert.equal(byId.outline.surface, "transparent");
  assert.notEqual(byId.outline.borderColor, "transparent");
  assert.notEqual(byId.note.surface, byId.card.surface);
  assert.notEqual(byId.note.borderColor, "transparent");
  assert.equal(new Set(Object.values(byId).map((r) => r.borderWidth)).size, 1);
});

test("normalizeBoxStyle rejects junk and keeps valid values", () => {
  assert.deepEqual(normalizeBoxStyle({ preset: "evil", padding: 5, radius: "round" }), { preset: "card", padding: "normal", radius: "round" });
  assert.ok(sameBoxStyle(undefined, { preset: "card" }));
  assert.ok(!sameBoxStyle({ preset: "note" }, undefined));
});

test("style is stored only when non-default, and old bitmap ids do not change", () => {
  assert.equal("style" in normalizeMarkdownBoxData({ source: "a" }), false);
  assert.deepEqual(normalizeMarkdownBoxData({ source: "a", style: { preset: "note" } }).style, { preset: "note", padding: "normal", radius: "soft" });
  const base = { source: "a", theme: "light", width: 380 };
  assert.equal(markdownBoxFileId(base), markdownBoxFileId({ ...base, style: DEFAULT_BOX_STYLE }));
  assert.notEqual(markdownBoxFileId(base), markdownBoxFileId({ ...base, style: { preset: "outline" } }));
});

test("padding changes the layout; default layout is unchanged", () => {
  const source = "a fairly long paragraph ".repeat(12);
  const normal = layoutMarkdownBox(fakeCtx(), source, { width: 300, theme: "light" });
  const same = layoutMarkdownBox(fakeCtx(), source, { width: 300, theme: "light", style: DEFAULT_BOX_STYLE });
  const roomy = layoutMarkdownBox(fakeCtx(), source, { width: 300, theme: "light", style: { padding: "roomy" } });
  assert.equal(normal.height, same.height);
  assert.ok(roomy.height > normal.height, "roomy padding is taller (narrower content wraps more + larger insets)");
  assert.equal(normal.box.paddingX, BOX_PADDINGS.normal.x);
});

test("painter skips fill for plain/outline and strokes only a visible border", () => {
  const calls = [];
  const ctx = new Proxy({ font: "", measureText: (t) => ({ width: t.length * 7 }) }, {
    get: (target, prop) => (prop in target ? target[prop] : (...args) => { calls.push(String(prop)); }),
    set: (target, prop, value) => { target[prop] = value; if (prop === "strokeStyle") calls.push("strokeStyle"); return true; },
  });
  const paint = (style) => { calls.length = 0; drawMarkdownBox(ctx, layoutMarkdownBox(fakeCtx(), "", { width: 200, theme: "light", style })); return calls.slice(); };
  assert.ok(paint({ preset: "card" }).includes("fill"));
  assert.ok(!paint({ preset: "card" }).includes("strokeStyle"));
  assert.ok(!paint({ preset: "plain" }).includes("strokeStyle"));
  assert.ok(paint({ preset: "outline" }).includes("strokeStyle"));
});

/* ------------------------------------------------------------------ Phase 1: reflow on resize */

test("reflowTargets only returns boxes whose width really changed during the gesture", () => {
  const elements = [box("a", 500), box("b", 380), box("c", 381.5), { id: "t", type: "text", width: 99 }];
  const before = new Map([["a", 380], ["b", 380], ["c", 380], ["t", 50]]);
  const targets = reflowTargets(before, elements);
  assert.deepEqual(targets.map((t) => [t.element.id, t.width]), [["a", 500]]);
  assert.deepEqual(reflowTargets(null, elements), []);
  assert.equal(reflowTargets(new Map([["a", 380]]), [box("a", 5000)])[0].width, MD_METRICS.maxWidth, "clamped");
});

test("snapshotBoxWidths ignores non-box elements", () => {
  const snap = snapshotBoxWidths([box("a", 300), { id: "x", type: "rectangle", width: 10 }]);
  assert.deepEqual([...snap.entries()], [["a", 300]]);
});

/* ------------------------------------------------------------------ Phase 3: rich formatting */

test("the pinned toolbar is untouched and the extras are separate", () => {
  assert.equal(TOOLBAR_ACTIONS.length, 10);
  assert.deepEqual(EXTRA_FORMAT_ACTIONS.map((a) => a.id), ["h3", "strike", "ol", "task", "hr"]);
});

test("H3, strikethrough, numbered list, checklist and divider actions", () => {
  assert.equal(applyToolbarAction("h3", { value: "title", selectionStart: 5, selectionEnd: 5 }).value, "### title");
  assert.equal(applyToolbarAction("h3", { value: "### title", selectionStart: 5, selectionEnd: 5 }).value, "title");
  const strike = applyToolbarAction("strike", { value: "hi there", selectionStart: 3, selectionEnd: 8 });
  assert.equal(strike.value, "hi ~~there~~");
  assert.equal(applyToolbarAction("ol", {}).text, "1. First\n2. Second");
  assert.equal(applyToolbarAction("task", {}).text, "- [ ] Task one\n- [ ] Task two");
  assert.equal(applyToolbarAction("hr", {}).text, "---");
});

test("Ctrl/Cmd shortcuts map to existing actions", () => {
  assert.deepEqual([FORMAT_SHORTCUTS.b, FORMAT_SHORTCUTS.i, FORMAT_SHORTCUTS.k], ["bold", "italic", "link"]);
  for (const action of Object.values(FORMAT_SHORTCUTS)) assert.ok(applyToolbarAction(action, { value: "x", selectionStart: 0, selectionEnd: 1 }), action);
});

/* ------------------------------------------------------------------ wiring */

test("editor, layer, scene and renderer are wired to style and reflow", () => {
  const editor = read("../src/components/app/MarkdownBoxEditor.jsx");
  for (const needle of ["md-box-style", "FORMAT_SHORTCUTS", "style: styleRef.current", "--md-box-line"]) assert.ok(editor.includes(needle), needle);
  const layer = read("../src/components/app/MarkdownBoxLayer.jsx");
  for (const needle of ["reflowMarkdownBoxes", "snapshotBoxWidths", "reflowTargets", "sameBoxStyle", "lastStyleRef"]) assert.ok(layer.includes(needle), needle);
  assert.match(read("../src/features/canvas/markdownBox/markdownBoxScene.js"), /export async function reflowMarkdownBoxes/);
  assert.match(read("../src/features/canvas/markdownBox/markdownBoxScene.js"), /insertMarkdownBox\(api, \{ x, y, source = "", theme, width, style, \.\.\.text \}\)/);
  assert.match(read("../src/features/canvas/markdownBox/markdownBoxRenderer.js"), /renderMarkdownBoxImage\(\{ source, theme, width, style, \.\.\.text \}/);
  assert.match(read("../src/styles/markdown-box.css"), /var\(--md-box-line, transparent\)/);
});

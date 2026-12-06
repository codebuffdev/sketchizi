import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  DEFAULT_LINE_HEIGHT, LINE_SPACINGS, TEXT_FORMAT_DEFAULTS,
  applyTextFormat, isTextFormatDefault, nearestLineSpacing, normalizeTextAlign, resetTextFormat,
} from "../src/features/canvas/textFormatting.js";
import { normalizeFontFamilyId } from "../src/features/canvas/fontFamilyDefaults.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const dock = read("../src/components/app/ToolOptionsDock.jsx");

const text = (extra = {}) => ({
  id: "t", type: "text", x: 100, y: 50, width: 80, height: 50, text: "one\ntwo", originalText: "one\ntwo",
  fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left", strokeColor: "#1e1e1e", opacity: 100, ...extra,
});
// 10px per character, one line box = fontSize * lineHeight.
const measure = ({ text: t, fontSize, lineHeight }) => {
  const lines = t.split("\n");
  return { width: Math.max(...lines.map((l) => l.length)) * 10, height: lines.length * fontSize * lineHeight };
};

/* ------------------------------------------------------------------ model */

test("alignment changes only textAlign and leaves geometry alone", () => {
  const el = text();
  const next = applyTextFormat(el, { textAlign: "center" });
  assert.equal(next.textAlign, "center");
  assert.deepEqual([next.x, next.y, next.width, next.height], [el.x, el.y, el.width, el.height]);
  assert.equal(normalizeTextAlign("justify"), "left", "unknown values fall back to left");
  assert.equal(applyTextFormat(el, { textAlign: "justify" }), el, "an invalid value that equals the current one is a no-op");
});

test("no-op patches, non-text elements and empty patches return the same reference", () => {
  const el = text();
  assert.equal(applyTextFormat(el, { textAlign: "left", lineHeight: 1.25 }), el);
  assert.equal(applyTextFormat(el, {}), el);
  const rect = { id: "r", type: "rectangle", textAlign: "left" };
  assert.equal(applyTextFormat(rect, { textAlign: "right" }), rect);
});

test("line spacing recomputes the height from the line count and keeps the top edge", () => {
  const el = text();
  const next = applyTextFormat(el, { lineHeight: 2 });
  assert.equal(next.lineHeight, 2);
  assert.equal(next.height, 2 * 20 * 2);
  assert.equal(next.y, el.y);
  assert.equal(next.width, el.width);
});

test("line spacing is clamped to a sane range", () => {
  assert.equal(applyTextFormat(text(), { lineHeight: 50 }).lineHeight, 3);
  assert.equal(applyTextFormat(text(), { lineHeight: 0 }).lineHeight, 0.8);
});

test("with a measurer, auto-sized text takes its width and height from it and stays anchored to its alignment edge", () => {
  const left = applyTextFormat(text({ width: 100 }), { fontSize: 40 }, { measure });
  assert.equal(left.width, 30);
  assert.equal(left.height, 2 * 40 * 1.25);
  assert.equal(left.x, 100, "left-aligned text keeps its left edge");
  const right = applyTextFormat(text({ width: 100, textAlign: "right" }), { fontSize: 40 }, { measure });
  assert.equal(right.x + right.width, 200, "right-aligned text keeps its right edge");
  const center = applyTextFormat(text({ width: 100, textAlign: "center" }), { fontSize: 40 }, { measure });
  assert.equal(center.x + center.width / 2, 150, "centered text keeps its center");
});

test("fixed-width and container-bound text keep their width; bound text stays vertically centred", () => {
  const fixed = applyTextFormat(text({ autoResize: false, width: 300 }), { lineHeight: 2 }, { measure });
  assert.equal(fixed.width, 300);
  assert.equal(fixed.height, 2 * 20 * 2, "height comes from the wrapped line count, not the measurer");
  const bound = applyTextFormat(text({ containerId: "c", verticalAlign: "middle", height: 50, width: 120 }), { lineHeight: 2 }, { measure });
  assert.equal(bound.width, 120);
  assert.equal(bound.height, 80);
  assert.equal(bound.y, 50 - 15, "grew by 30, so it moves up 15 to keep its centre");
  const top = applyTextFormat(text({ containerId: "c", verticalAlign: "top" }), { lineHeight: 2 }, { measure });
  assert.equal(top.y, 50, "top-aligned bound text keeps its top");
});

test("nearestLineSpacing snaps font-specific line heights to the closest option", () => {
  assert.deepEqual(LINE_SPACINGS.map(([v]) => v), [1, 1.25, 1.5, 2]);
  assert.equal(nearestLineSpacing(1.15), 1.25);
  assert.equal(nearestLineSpacing(1.35), 1.25);
  assert.equal(nearestLineSpacing(1.4), 1.5);
  assert.equal(nearestLineSpacing(1), 1);
  assert.equal(nearestLineSpacing(undefined), DEFAULT_LINE_HEIGHT);
  assert.equal(nearestLineSpacing("junk"), DEFAULT_LINE_HEIGHT);
});

test("reset restores every text-format default, keeps unrelated data, and is idempotent", () => {
  const messy = text({
    strokeColor: "#e05252", opacity: 40, fontSize: 36, fontFamily: 8, textAlign: "right", lineHeight: 2,
    customData: { markdownHeading: 1 }, id: "keep-me",
  });
  assert.equal(isTextFormatDefault(messy), false);
  const reset = resetTextFormat(messy, { measure });
  for (const [key, value] of Object.entries(TEXT_FORMAT_DEFAULTS)) assert.equal(reset[key], value, key);
  assert.equal(isTextFormatDefault(reset), true);
  assert.deepEqual(reset.customData, { markdownHeading: 1 });
  assert.equal(reset.id, "keep-me");
  assert.equal(resetTextFormat(reset, { measure }), reset, "resetting twice changes nothing");
  assert.equal(isTextFormatDefault({ type: "rectangle" }), true);
});

test("reset defaults agree with the text tool's factory preset", async () => {
  const { DEFAULT_TOOL_STYLE_PRESETS } = await import("../src/features/canvas/toolStylePresets.js");
  const preset = DEFAULT_TOOL_STYLE_PRESETS.text;
  for (const key of ["strokeColor", "opacity", "fontSize", "textAlign"]) assert.equal(TEXT_FORMAT_DEFAULTS[key], preset[key], key);
});

/* ------------------------------------------------------------------ dock wiring */

test("every font offered in the dock is a supported Excalidraw id with a glyph preview", () => {
  const list = dock.match(/const FONT_FAMILIES = (\[\[[\s\S]*?\]\]);/)[1];
  const ids = [...list.matchAll(/\[(\d+),/g)].map((m) => Number(m[1]));
  assert.deepEqual(ids.sort((a, b) => a - b), [1, 3, 4, 5, 6, 7, 8, 9]);
  for (const id of ids) {
    assert.notEqual(normalizeFontFamilyId(id), null, `font id ${id}`);
    assert.match(dock, new RegExp(`\\n\\s+${id}: '"[A-Za-z ]+"`), `glyph family for ${id}`);
  }
});

test("new fonts ship with the app", () => {
  const files = { Virgil: "Virgil-Regular.woff2", Nunito: "Nunito-Regular-", Liberation: "LiberationSans-Regular.woff2" };
  for (const [dir, prefix] of Object.entries(files)) {
    const found = readdirSync(new URL(`../public/fonts/${dir}/`, import.meta.url)).some((name) => name.startsWith(prefix));
    assert.ok(found, `${dir} font file`);
  }
});

test("alignment, line spacing and reset controls are wired into the Typography group", () => {
  const typography = dock.slice(dock.indexOf('<DockGroup label="Typography">'), dock.indexOf('<DockGroup label="Shape modifiers & layers">'));
  assert.match(typography, /role="group" aria-label="Text alignment"/);
  assert.match(typography, /TEXT_ALIGNMENTS\.map/);
  assert.match(typography, /aria-pressed=\{textAlign === value\}/);
  assert.match(typography, /<DockSelect label="Line spacing"[\s\S]*?preserveFocus disabled=\{!hasTextTarget\}/);
  assert.match(typography, /aria-label="Reset text formatting"[\s\S]*?onClick=\{resetTextFormatting\}/);
  // Buttons must not blur the text editor and collapse the highlight.
  assert.match(typography, /aria-label=\{label\} title=\{label\} onMouseDown=\{keepTextSelection\} onClick=\{\(\) => updateTextAlign\(value\)\}/);
  assert.match(typography, /onMouseDown=\{keepTextSelection\} onClick=\{resetTextFormatting\}/);
});

test("text formatting goes through one path that only touches text elements and records undo", () => {
  assert.match(dock, /const updateTextFormat = \(patch, remember = \{\}\) =>/);
  assert.match(dock, /applyTextFormat\(element, patch, \{ measure: measureTextBlock \}\)/);
  assert.match(dock, /element\.type === "text" && !element\.isDeleted/);
  assert.match(dock, /if \(patched === element\) return element;/);
  assert.match(dock, /currentItemTextAlign: normalizeTextAlign\(patch\.textAlign\)/);
  assert.match(dock, /const resetTextFormatting = \(\) => updateTextFormat\(TEXT_FORMAT_DEFAULTS\)/);
});

test("the dock does not bring the removed inline-runs feature back", () => {
  assert.ok(!/TEXT_RUNS_CHANGED|applyColorToElement|withoutRuns|getTextEditSelection/.test(dock));
  assert.ok(!/features\/canvas\/(textRuns|runsDom|textEditorRunsMirror|richTextRender|textSelectionTracker)/.test(dock));
});

test("glyph and styles exist for the new controls", () => {
  assert.match(dock, /name\.includes\("line spacing"\)/);
  const css = read("../src/styles/contextual-dock-polish.css");
  for (const needle of [".sk-tool-text-align-button.is-active", ".sk-tool-text-reset", ".app.theme-light .sketchizi-tool-options-dock .sk-tool-text-align-button"]) {
    assert.ok(css.includes(needle), needle);
  }
});

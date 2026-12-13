import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEXT_CASES, TEXT_WRAP_MODES, applyTextCase, applyTextWrap, canChangeTextWrap, textWrapModeOf, transformCase,
} from "../src/features/canvas/textFormatting.js";
import { plainTextToMarkdown } from "../src/features/canvas/markdownBox/textToMarkdown.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const dock = read("../src/components/app/ToolOptionsDock.jsx");
const text = (extra = {}) => ({
  id: "t", type: "text", x: 100, y: 50, width: 80, height: 25, text: "hello world", originalText: "hello world",
  fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left", ...extra,
});
const measure = ({ text: t, fontSize, lineHeight }) => {
  const lines = t.split("\n");
  return { width: Math.max(...lines.map((l) => l.length)) * 10, height: lines.length * fontSize * lineHeight };
};

/* ------------------------------------------------------------------ text case */

test("case transforms", () => {
  assert.equal(transformCase("Hello World", "upper"), "HELLO WORLD");
  assert.equal(transformCase("Hello World", "lower"), "hello world");
  assert.equal(transformCase("the QUICK brown-fox (jumps) don't stop", "title"), "The Quick Brown-Fox (Jumps) Don't Stop");
  assert.equal(transformCase("line one\nline two", "title"), "Line One\nLine Two", "newlines are word boundaries");
  assert.equal(transformCase("ünïcode éa", "title"), "Ünïcode Éa", "non-ASCII letters");
  assert.equal(transformCase("x", "nonsense"), "x");
  assert.deepEqual(TEXT_CASES.map(([id]) => id), ["upper", "lower", "title"]);
});

test("case changes text and originalText together, re-measures auto-sized text and keeps its alignment edge", () => {
  const next = applyTextCase(text({ width: 110 }), "upper", { measure });
  assert.equal(next.text, "HELLO WORLD");
  assert.equal(next.originalText, "HELLO WORLD");
  assert.equal(next.width, 110, "measurer width (11 chars * 10)");
  const right = applyTextCase(text({ width: 200, textAlign: "right" }), "upper", { measure });
  assert.equal(right.x + right.width, 300, "right edge stays put");
});

test("case keeps typed and wrapped line breaks in fixed-width text", () => {
  const wrapped = text({ autoResize: false, width: 90, height: 50, text: "hello\nworld", originalText: "hello world" });
  const next = applyTextCase(wrapped, "upper", { measure });
  assert.equal(next.text, "HELLO\nWORLD");
  assert.equal(next.originalText, "HELLO WORLD");
  assert.deepEqual([next.width, next.height], [90, 50], "fixed box keeps its size");
});

test("case is a no-op (same reference) when nothing changes, for bad modes and non-text", () => {
  const upper = text({ text: "ABC", originalText: "ABC" });
  assert.equal(applyTextCase(upper, "upper"), upper);
  const plain = text();
  assert.equal(applyTextCase(plain, "sideways"), plain);
  const rect = { id: "r", type: "rectangle" };
  assert.equal(applyTextCase(rect, "upper"), rect);
});

/* ------------------------------------------------------------------ wrap mode */

test("wrap mode is read from autoResize", () => {
  assert.equal(textWrapModeOf(text()), "auto");
  assert.equal(textWrapModeOf(text({ autoResize: true })), "auto");
  assert.equal(textWrapModeOf(text({ autoResize: false })), "fixed");
  assert.deepEqual(TEXT_WRAP_MODES.map(([id]) => id), ["auto", "fixed"]);
});

test("fixed keeps the current box and just stops auto-sizing", () => {
  const el = text({ width: 110 });
  const next = applyTextWrap(el, "fixed", { measure });
  assert.equal(next.autoResize, false);
  assert.deepEqual([next.x, next.y, next.width, next.height, next.text], [el.x, el.y, el.width, el.height, el.text]);
});

test("auto unwraps the text and hugs it, anchored to its alignment edge", () => {
  const fixed = text({ autoResize: false, width: 60, height: 50, text: "hello\nworld", originalText: "hello world" });
  const next = applyTextWrap(fixed, "auto", { measure });
  assert.equal(next.autoResize, true);
  assert.equal(next.text, "hello world");
  assert.equal(next.originalText, "hello world");
  assert.deepEqual([next.width, next.height], [110, 25]);
  const right = applyTextWrap({ ...fixed, textAlign: "right" }, "auto", { measure });
  assert.equal(right.x + right.width, fixed.x + fixed.width, "right edge stays put");
});

test("wrap is a no-op when already in that mode and never applies to container-bound text", () => {
  const el = text();
  assert.equal(applyTextWrap(el, "auto", { measure }), el);
  const bound = text({ containerId: "c", autoResize: false });
  assert.equal(canChangeTextWrap(bound), false);
  assert.equal(applyTextWrap(bound, "auto", { measure }), bound);
  assert.equal(applyTextWrap(el, "bogus", { measure }), el);
  assert.equal(canChangeTextWrap({ type: "rectangle" }), false);
});

/* ------------------------------------------------------------------ text -> markdown */

test("plain lines become paragraphs so line breaks survive Markdown's soft-break joining", () => {
  assert.equal(plainTextToMarkdown("hello\nworld"), "hello\n\nworld");
  assert.equal(plainTextToMarkdown("single"), "single");
  assert.equal(plainTextToMarkdown("a\n\nb"), "a\n\nb", "existing blank lines are kept, not doubled");
  assert.equal(plainTextToMarkdown("  trailing  \n\n"), "  trailing");
  assert.equal(plainTextToMarkdown("a\r\nb"), "a\n\nb");
  assert.equal(plainTextToMarkdown(undefined), "");
});

test("list lines stay one list and fenced code is left alone", () => {
  assert.equal(plainTextToMarkdown("- a\n- b\n1. c\n2) d"), "- a\n- b\n1. c\n2) d");
  assert.equal(plainTextToMarkdown("- a\n- b\ntext"), "- a\n- b\n\ntext");
  assert.equal(plainTextToMarkdown("x\n```\nl1\nl2\n```\ny"), "x\n```\nl1\nl2\n```\n\ny");
});

test("Markdown the author typed is not escaped", () => {
  assert.equal(plainTextToMarkdown("**bold** and *it*"), "**bold** and *it*");
});

/* ------------------------------------------------------------------ wiring */

test("the Text tools group exposes case, wrap and Markdown conversion", () => {
  const group = dock.slice(dock.indexOf('<DockGroup label="Text tools">'), dock.indexOf('<DockGroup label="Shape modifiers & layers">'));
  assert.match(group, /<DockSelect label="Text case" value=\{null\} onChange=\{updateTextCase\} preserveFocus disabled=\{!hasTextTarget\}/);
  assert.match(group, /<DockSelect label="Text wrap" value=\{textWrap\} onChange=\{updateTextWrap\} preserveFocus disabled=\{!wrapTargets\.length\}/);
  assert.match(group, /aria-label="Convert to Markdown box" disabled=\{!canConvertToMarkdown\}/);
  assert.match(group, /onMouseDown=\{keepTextSelection\} onClick=\{convertToMarkdownBox\}/);
});

test("all text edits share one path; Markdown conversion needs one free, non-editing text box", () => {
  assert.match(dock, /const mapTextTargets = \(transform\) =>/);
  assert.match(dock, /applyTextCase\(element, mode, \{ measure: measureTextBlock \}\)/);
  assert.match(dock, /applyTextWrap\(element, mode, \{ measure: measureTextBlock \}\)/);
  assert.match(dock, /isSelection && !editingTextElement && selected\.length === 1\s+&& canChangeTextWrap\(selected\[0\]\)/);
});

test("conversion replaces the text in one undoable scene update and carries group and frame over", () => {
  const scene = read("../src/features/canvas/markdownBox/markdownBoxScene.js");
  const fn = scene.slice(scene.indexOf("export async function convertTextToMarkdownBox"), scene.indexOf("const mapElement"));
  assert.equal((fn.match(/api\.updateScene\(/g) || []).length, 1, "exactly one scene update = one undo step");
  assert.match(fn, /isDeleted: true/);
  assert.match(fn, /captureUpdate: CaptureUpdateAction\.IMMEDIATELY/);
  assert.match(fn, /groupIds: textElement\.groupIds \|\| \[\], frameId: textElement\.frameId \?\? null/);
  assert.match(fn, /style: \{ preset: "plain" \}/);
});

test("the new controls neither reintroduce inline runs nor lack styles", () => {
  assert.ok(!/TEXT_RUNS_CHANGED|applyColorToElement|withoutRuns|getTextEditSelection/.test(dock));
  const css = read("../src/styles/contextual-dock-polish.css");
  assert.ok(css.includes(".sk-tool-text-markdown"));
  assert.match(dock, /name\.includes\("text case"\)/);
  assert.match(dock, /name\.includes\("text wrap"\)/);
});

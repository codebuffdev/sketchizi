import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { colorMarkdown, colorValue, isColorId, isCustomColor, parseInlineNodes, stripColorTags } from "../src/features/markdown/markdownDocModel.js";
import { inlineToHtml } from "../src/features/markdown/inlineEditing.js";
import { fitPopover } from "../src/features/markdown/popoverFit.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("custom #rrggbb colours are valid colour ids; junk is not", () => {
  assert.ok(isCustomColor("#ff8800") && isColorId("#FF8800") && isColorId("red") && isColorId("default"));
  for (const bad of ["#ff88", "#ff88000", "ff8800", "#gg0000", "url(x)", "#ff8800;x", "", null]) assert.equal(isColorId(bad), false, String(bad));
  assert.equal(colorValue("#AABBCC", "text"), "#aabbcc");
  assert.equal(colorValue("red", "text"), "#d44c47");
  assert.equal(colorValue("red", "bg", true), "#594141");
});

test("a custom colour survives markdown -> nodes -> markdown", () => {
  const md = colorMarkdown("hello", { tc: "#ff8800", bg: "#112233" });
  assert.equal(md, '<span data-tc="#ff8800" data-bg="#112233">hello</span>');
  const [node] = parseInlineNodes(md);
  assert.equal(node.t, "color");
  assert.equal(node.tc, "#ff8800");
  assert.equal(node.bg, "#112233");
  assert.equal(stripColorTags(md), "hello");
});

test("uppercase hex is normalised on read; invalid hex is dropped (text kept, no span)", () => {
  const [ok] = parseInlineNodes('<span data-tc="#FFAA00">x</span>');
  assert.equal(ok.tc, "#ffaa00");
  const bad = parseInlineNodes('<span data-tc="#fa0">x</span>');
  assert.ok(bad.every((n) => n.t !== "color"));
});

test("the editor paints custom colours inline and keeps named colours on CSS", () => {
  const html = inlineToHtml('<span data-tc="#ff8800" data-bg="#112233">a</span> <span data-tc="red">b</span>');
  assert.match(html, /<span data-tc="#ff8800" data-bg="#112233" style="color:#ff8800;background-color:#112233">a<\/span>/);
  assert.match(html, /<span data-tc="red">b<\/span>/);
});

test("both colour menus offer a custom colour row", () => {
  const src = read("src/features/markdown/MarkdownTab.jsx");
  assert.equal((src.match(/<CustomColor kind="tc"/g) || []).length, 1, "above a selection");
  assert.equal((src.match(/<CustomColor kind="bg"/g) || []).length, 1);
  for (const file of ["NotebookDock", "PhoneWriting"]) assert.match(read(`src/features/markdown/${file}.jsx`), /<CustomColor kind=/, file);
});

/* ------------------------------------------------------------------ popover placement */
const viewport = { width: 1280, height: 800 };
const popup = { width: 280, height: 260 };
const anchorAt = (top) => ({ left: 600, right: 640, top, bottom: top + 28 });

test("room above: stays above when the toolbar is above the selection", () => {
  assert.deepEqual(fitPopover({ anchor: anchorAt(500), popup, viewport, preferBelow: false }), { below: false, maxHeight: null, dx: 0 });
});

test("near the top of the page (first lines): flips below instead of being cut off", () => {
  const r = fitPopover({ anchor: anchorAt(170), popup, viewport, preferBelow: false });
  assert.equal(r.below, true);
  assert.equal(r.maxHeight, null);
});

test("near the bottom: a below-preferring popover flips above", () => {
  assert.equal(fitPopover({ anchor: anchorAt(740), popup, viewport, preferBelow: true }).below, false);
});

test("a taller popover (custom picker open) that fits neither side is capped and scrolls", () => {
  const r = fitPopover({ anchor: anchorAt(300), popup: { width: 280, height: 900 }, viewport, preferBelow: false });
  assert.equal(r.below, true);
  assert.ok(r.maxHeight >= 140 && r.maxHeight < 900);
});

test("it is nudged back inside the window horizontally", () => {
  const left = fitPopover({ anchor: { left: 0, right: 30, top: 400, bottom: 428 }, popup, viewport });
  assert.ok(left.dx > 0);
  const right = fitPopover({ anchor: { left: 1250, right: 1280, top: 400, bottom: 428 }, popup, viewport });
  assert.ok(right.dx < 0);
});

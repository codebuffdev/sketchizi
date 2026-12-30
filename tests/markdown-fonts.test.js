import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MARKDOWN_FONTS, PAGE_FONT, colorMarkdown, fontCss, isFontId, parseInlineNodes, stripColorTags, stripFontTags } from "../src/features/markdown/markdownDocModel.js";
import { inlineToHtml } from "../src/features/markdown/inlineEditing.js";
import { DOCK_FONTS } from "../src/features/canvas/richText/textDockModel.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a Notebook offers the fonts of the text dock, in the same order, and Inter; IBM Plex Mono is the page itself", () => {
  const shared = MARKDOWN_FONTS.filter((f) => f.id !== "inter");
  assert.equal(shared.length, MARKDOWN_FONTS.length - 1);
  assert.deepEqual(shared.map((f) => f.label), DOCK_FONTS.map((f) => f.label));
  assert.deepEqual(shared.map((f) => f.label), ["Kalam", "Comic Shanns", "JetBrains Mono", "Zed Mono"]);
  for (const f of shared) assert.equal(f.css, DOCK_FONTS.find((d) => d.label === f.label).css);
});

test("words set in IBM Plex Mono or Inter keep it, whatever the page is written in", () => {
  assert.equal(PAGE_FONT.label, "IBM Plex Mono");
  for (const id of ["plex-mono", "inter"]) {
    assert.ok(isFontId(id));
    assert.equal(parseInlineNodes(`<span data-ff="${id}">x</span>`)[0].ff, id);
  }
});

test("font ids are validated", () => {
  assert.ok(isFontId("comic-shanns") && isFontId("default") && isFontId("mono"));
  for (const bad of ["Comic Shanns", "x;y", "url(x)", "", null]) assert.equal(isFontId(bad), false, String(bad));
  assert.equal(fontCss("kalam"), '"Kalam", cursive');
});

test("a font survives markdown -> nodes -> markdown, alone and with colours", () => {
  const md = colorMarkdown("hello", { ff: "comic-shanns" });
  assert.equal(md, '<span data-ff="comic-shanns">hello</span>');
  const [node] = parseInlineNodes(md);
  assert.equal(node.t, "color");
  assert.equal(node.ff, "comic-shanns");
  const both = colorMarkdown("hi", { tc: "red", ff: "kalam" });
  assert.equal(both, '<span data-tc="red" data-ff="kalam">hi</span>');
  assert.equal(stripColorTags(both), "hi");
});

test("unknown fonts are dropped without losing the text", () => {
  const nodes = parseInlineNodes('<span data-ff="nope">x</span>');
  assert.ok(nodes.every((n) => n.t !== "color" || !n.ff));
});

test("resetting the font keeps colours and removes empty runs", () => {
  assert.equal(stripFontTags('<span data-ff="kalam">a</span> b'), "a b");
  assert.equal(stripFontTags('<span data-tc="red" data-ff="kalam">a</span>'), '<span data-tc="red">a</span>');
  assert.equal(stripFontTags('<span data-ff="kalam">a <span data-tc="red">b</span> c</span>'), 'a <span data-tc="red">b</span> c');
  assert.equal(colorMarkdown("a", { ff: "default" }), "a");
});

test("the editor paints the font inline", () => {
  const html = inlineToHtml('<span data-ff="mono">x</span>');
  assert.match(html, /<span data-ff="mono" style="font-family:'JetBrains Mono', ui-monospace, monospace">x<\/span>/);
});

test("the toolbars expose the font menu", () => {
  const tab = read("src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /MARKDOWN_FONTS\.map/);
  assert.match(tab, /applyColor\(\{ ff: f\.id \}\)/);
  assert.match(tab, /aria-label="Fonts"/);
});

test("choosing a font also sets the typing font for new text, per tab", () => {
  const tab = read("src/features/markdown/MarkdownTab.jsx");
  assert.match(tab, /setTypingFont\(patch\.ff === "default" \? null : patch\.ff\)/);
  assert.match(tab, /data-typing-font=\{typingFont \|\| undefined\}/);
  assert.match(tab, /applyTypingFont\(el, el\.closest\?\.\("\.mdt-root"\)\?\.getAttribute\("data-typing-font"\), event\.nativeEvent\)/);
});

test("the typing font only wraps the first character of an empty block", () => {
  const src = read("src/features/markdown/inlineEditing.js");
  assert.match(src, /export function applyTypingFont/);
  assert.match(src, /text !== typed/); // existing text is never restyled
  assert.match(src, /sel\.collapse\(node, node\.data\.length\)/); // the caret stays inside the run
});

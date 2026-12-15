import test from "node:test";
import assert from "node:assert/strict";
import { inlineToPlainText, parseInlineNodes } from "../src/features/markdown/markdownDocModel.js";
import { inlineToHtml } from "../src/features/markdown/inlineEditing.js";
import { blocksFromMarkdown, blocksToMarkdown, convertBlock, makeBlock, splitMdLines } from "../src/features/markdown/markdownBlocksModel.js";

test("<u>…</u> parses to an underline run and renders as <u>", () => {
  const nodes = parseInlineNodes("a <u>under</u> b");
  assert.deepEqual(nodes.map((n) => n.t), ["text", "u", "text"]);
  assert.equal(inlineToHtml("a <u>under</u> b"), "a <u>under</u> b");
  assert.equal(inlineToPlainText(nodes), "a under b");
});

test("underline nests with bold and with colour / font runs, and survives a save round trip", () => {
  const md = '<span data-ff="kalam"><u>**x**</u> y</span>';
  assert.equal(blocksToMarkdown(blocksFromMarkdown(md)).trim(), md);
  assert.equal(inlineToHtml("<u>**x**</u>"), "<u><strong>x</strong></u>");
});

test("an unclosed or empty <u> stays literal text", () => {
  assert.deepEqual(parseInlineNodes("<u>open").map((n) => n.t), ["text"]);
  assert.deepEqual(parseInlineNodes("<u> </u>").map((n) => n.t), ["text"]);
});

test("a multi-line underlined paragraph becomes one list item per line, each still underlined", () => {
  assert.deepEqual(splitMdLines("<u>a\nb</u>"), ["<u>a</u>", "<u>b</u>"]);
  const p = makeBlock("paragraph", { md: "<u>a\nb</u>" });
  const out = convertBlock([p], p.id, { type: "li", ordered: false });
  assert.deepEqual(out.filter((b) => b.md).map((b) => b.md), ["<u>a</u>", "<u>b</u>"]);
});

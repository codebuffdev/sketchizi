import test from "node:test";
import assert from "node:assert/strict";
import {
  CALLOUT_KINDS, blocksFromMarkdown, blocksToMarkdown, blockSpan, convertBlock, convertBlocks, insertTableAt, makeBlock, moveBlock, moveBlockTo, parseTsv,
  splitBlock, tableFromRows, tableFromTsv, duplicateBlock,
} from "../src/features/markdown/markdownBlocksModel.js";
import { findIndices, replaceAllIn, wrapIndex } from "../src/features/markdown/findReplace.js";
import { codeLanguageFor, highlightLines } from "../src/features/markdown/codeHighlight.js";

const roundTrip = (md) => blocksToMarkdown(blocksFromMarkdown(md));
/** Markdown -> blocks -> Markdown must reach a fixed point after one pass, or the editor would rewrite files on every save. */
const assertStable = (md) => {
  const once = roundTrip(md);
  assert.equal(roundTrip(once), once, `not stable for:\n${md}`);
  return once;
};

const SAMPLES = {
  headings: "# One\n\n## Two\n\n### Three\n",
  inline: "Some **bold**, *italic*, ~~gone~~, `code` and a [link](https://example.com).\n",
  bullets: "- a\n- b\n  - c\n    - d\n- e\n",
  numbered: "1. first\n2. second\n   1. nested\n3. third\n",
  tasks: "- [x] done\n- [ ] todo\n  - [ ] child\n",
  quote: "> one\n> two\n>\n> three\n",
  code: "```js\nconst a = 1;\n\nconst b = 2;\n```\n",
  codeWithFence: "~~~md\n```\ninner\n```\n~~~\n",
  table: "| A | B |\n| :--- | ---: |\n| 1 | 2 |\n| x \\| y | z |\n",
  rule: "before\n\n---\n\nafter\n",
  image: "![cap](https://example.com/a.png)\n",
  callout: "> [!WARNING]\n> Careful here\n> second line\n",
  mixed: "# Title\n\nIntro.\n\n- [ ] a\n- [x] b\n\n> [!TIP]\n> Use it\n\n```py\nprint(1)\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n",
};

for (const [name, md] of Object.entries(SAMPLES)) {
  test(`round trip is stable: ${name}`, () => { assertStable(md); });
}

test("round trip keeps the content of canonical documents byte for byte", () => {
  for (const name of ["headings", "inline", "bullets", "tasks", "quote", "code", "rule", "callout", "mixed"]) {
    assert.equal(roundTrip(SAMPLES[name]), SAMPLES[name], name);
  }
});

test("table alignment survives", () => {
  const [table] = blocksFromMarkdown(SAMPLES.table);
  assert.deepEqual(table.align, ["left", "right"]);
  assert.equal(table.rows[1][0], "x | y");
});

test("callouts: every kind parses, keeps its text and serialises as a GitHub alert", () => {
  for (const kind of CALLOUT_KINDS) {
    const md = `> [!${kind.toUpperCase()}]\n> body\n`;
    const [block] = blocksFromMarkdown(md);
    assert.equal(block.type, "quote");
    assert.equal(block.callout, kind);
    assert.equal(block.md, "body");
    assert.equal(blocksToMarkdown([block]), md);
  }
});

test("callouts: lower case marker, inline body and empty body", () => {
  assert.equal(blocksFromMarkdown("> [!note] inline body")[0].md, "inline body");
  const [empty] = blocksFromMarkdown("> [!NOTE]\n");
  assert.equal(empty.callout, "note");
  assert.equal(empty.md, "");
  assert.equal(blocksToMarkdown([empty]), "> [!NOTE]\n");
});

test("callouts: unknown kinds stay ordinary quotes and a plain quote is not a callout", () => {
  const [q] = blocksFromMarkdown("> [!BANANA]\n> x\n");
  assert.equal(q.callout, null);
  assert.equal(q.md, "[!BANANA]\nx");
  assert.equal(blocksFromMarkdown("> just a quote")[0].callout, null);
});

test("callouts: convert to and from a quote, and Enter continues in a paragraph", () => {
  const [plain] = blocksFromMarkdown("> text");
  const asCallout = convertBlock([plain], plain.id, { type: "quote", callout: "tip" })[0];
  assert.equal(asCallout.callout, "tip");
  assert.equal(asCallout.md, "text");
  assert.equal(convertBlock([asCallout], asCallout.id, { type: "quote" })[0].callout, null);
  const split = splitBlock([asCallout], asCallout.id, "te", "xt");
  assert.equal(split.blocks[0].callout, "tip");
  assert.equal(split.blocks[1].type, "paragraph");
});

test("a callout followed by a quote stays two blocks", () => {
  const md = "> [!NOTE]\n> a\n>\n> b\n";
  const blocks = blocksFromMarkdown(md);
  assert.deepEqual(blocks.map((b) => [b.callout, b.md]), [["note", "a"], [null, "b"]]);
  assert.equal(blocksToMarkdown(blocks), md);
});

const listBlocks = () => blocksFromMarkdown("para\n\n- a\n  - a1\n  - a2\n- b\n\nend\n");

test("moveBlock moves a paragraph and reports edges", () => {
  const blocks = blocksFromMarkdown("one\n\ntwo\n\nthree\n");
  assert.equal(moveBlock(blocks, blocks[0].id, -1), null);
  const down = moveBlock(blocks, blocks[0].id, 1);
  assert.deepEqual(down.map((b) => b.md), ["two", "one", "three"]);
  const up = moveBlock(blocks, blocks[2].id, -1);
  assert.deepEqual(up.map((b) => b.md), ["one", "three", "two"]);
});

test("moveBlock keeps nested list items with their parent", () => {
  const blocks = listBlocks();
  const a = blocks.find((b) => b.md === "a");
  assert.deepEqual(blockSpan(blocks, blocks.indexOf(a)), [1, 4]);
  const down = moveBlock(blocks, a.id, 1);
  assert.deepEqual(down.map((b) => b.md), ["para", "b", "a", "a1", "a2", "end"]);
  const b = blocks.find((x) => x.md === "b");
  const up = moveBlock(blocks, b.id, -1);
  assert.deepEqual(up.map((x) => x.md), ["para", "b", "a", "a1", "a2", "end"]);
});

test("moveBlockTo drops before or after a target and ignores no-op drops", () => {
  const blocks = blocksFromMarkdown("one\n\ntwo\n\nthree\n");
  const [one, two, three] = blocks;
  assert.deepEqual(moveBlockTo(blocks, one.id, three.id, true).map((b) => b.md), ["two", "three", "one"]);
  assert.deepEqual(moveBlockTo(blocks, three.id, one.id, false).map((b) => b.md), ["three", "one", "two"]);
  assert.equal(moveBlockTo(blocks, two.id, two.id, true), null);
  assert.equal(moveBlockTo(blocks, two.id, one.id, true), null); // already right after it
  assert.equal(moveBlockTo(blocks, two.id, "missing", true), null);
});

test("moveBlockTo refuses to drop a list item into its own children and lands below nested items", () => {
  const blocks = listBlocks();
  const a = blocks.find((b) => b.md === "a");
  const a1 = blocks.find((b) => b.md === "a1");
  assert.equal(moveBlockTo(blocks, a.id, a1.id, true), null);
  const para = blocks[0];
  const moved = moveBlockTo(blocks, para.id, a.id, true);
  assert.deepEqual(moved.map((b) => b.md), ["a", "a1", "a2", "para", "b", "end"]);
});

test("moves never lose or duplicate blocks, and never end on a block you cannot type after", () => {
  const blocks = blocksFromMarkdown(SAMPLES.mixed);
  for (const b of blocks) for (const dir of [-1, 1]) {
    const moved = moveBlock(blocks, b.id, dir);
    if (!moved) continue;
    assert.deepEqual([...moved].map((x) => x.id).sort().filter((id) => blocks.some((o) => o.id === id)), blocks.map((x) => x.id).sort());
    assert.ok(["paragraph", "heading", "li", "quote"].includes(moved[moved.length - 1].type));
  }
});

test("spreadsheet paste: TSV becomes a table, first row is the header", () => {
  const table = tableFromTsv("Name\tQty\nApple\t3\nPear\t5\n");
  assert.deepEqual(table.header, ["Name", "Qty"]);
  assert.deepEqual(table.rows, [["Apple", "3"], ["Pear", "5"]]);
  assert.equal(blocksToMarkdown([table]), "| Name | Qty |\n| --- | --- |\n| Apple | 3 |\n| Pear | 5 |\n");
});

test("spreadsheet paste: quoted cells with tabs, quotes and newlines", () => {
  const rows = parseTsv('a\tb\n"x\ty"\t"he said ""hi"""\n"line1\nline2"\tz\n');
  assert.deepEqual(rows, [["a", "b"], ["x\ty", 'he said "hi"'], ["line1\nline2", "z"]]);
  assert.equal(tableFromRows(rows).rows[1][0], "line1 line2");
});

test("spreadsheet paste: plain text and one-column data are not tables", () => {
  assert.equal(tableFromTsv("just text"), null);
  assert.equal(tableFromTsv("a\tb\nonly one cell"), null);
  assert.equal(tableFromRows([["solo"]]), null);
});

test("spreadsheet paste: ragged rows are padded and a header-only paste still has a body row", () => {
  const ragged = tableFromRows([["a", "b", "c"], ["1"]]);
  assert.deepEqual(ragged.rows, [["1", "", ""]]);
  const headerOnly = tableFromRows([["a", "b"]]);
  assert.deepEqual(headerOnly.rows, [["", ""]]);
});

test("insertTableAt replaces an empty paragraph and otherwise goes after the block", () => {
  const table = tableFromRows([["a", "b"], ["1", "2"]]);
  const empty = [makeBlock("paragraph")];
  const replaced = insertTableAt(empty, empty[0].id, table);
  assert.equal(replaced.blocks[0].type, "table");
  assert.equal(replaced.focus.key, `${table.id}:-1:0`);
  const text = [makeBlock("paragraph", { md: "hi" })];
  assert.deepEqual(insertTableAt(text, text[0].id, table).blocks.map((b) => b.type), ["paragraph", "table", "paragraph"]);
});

test("find: case handling, overlap and empty queries", () => {
  assert.deepEqual(findIndices("Foo foo FOO", "foo"), [0, 4, 8]);
  assert.deepEqual(findIndices("Foo foo FOO", "foo", { caseSensitive: true }), [4]);
  assert.deepEqual(findIndices("aaaa", "aa"), [0, 2]);
  assert.deepEqual(findIndices("abc", ""), []);
  assert.deepEqual(findIndices("", "x"), []);
});

test("replace all and index wrapping", () => {
  assert.equal(replaceAllIn("a-b-a", "a", "xx"), "xx-b-xx");
  assert.equal(replaceAllIn("A a", "a", "z", { caseSensitive: true }), "A z");
  assert.equal(wrapIndex(-1, 3), 2);
  assert.equal(wrapIndex(3, 3), 0);
  assert.equal(wrapIndex(1, 0), -1);
});

test("code highlighting: aliases resolve, unknown languages stay plain, tokens rebuild the source exactly", () => {
  assert.equal(codeLanguageFor("JS"), "javascript");
  assert.equal(codeLanguageFor("ts"), "typescript");
  assert.equal(codeLanguageFor("shell"), "bash");
  assert.equal(codeLanguageFor("yml"), "yaml");
  assert.equal(codeLanguageFor("python"), "python");
  assert.equal(codeLanguageFor("mermaid"), "plain");
  assert.equal(codeLanguageFor("brainfuck"), "plain");
  assert.equal(codeLanguageFor(""), "plain");
  const code = 'const x = "hi"; // note\nif (x) {\n  return 42;\n}\n';
  const lines = highlightLines(code, "js");
  assert.equal(lines.map((l) => l.map((t) => t.text).join("")).join("\n"), code.replace(/\n$/, "\n"));
  const types = new Set(lines.flat().map((t) => t.type));
  assert.ok(types.has("keyword") && types.has("string") && types.has("comment") && types.has("number"));
  assert.deepEqual([...new Set(highlightLines("plain words", "").flat().map((t) => t.type))], ["plain"]);
});

test("duplicateBlock copies a block below itself with a fresh id", () => {
  const blocks = blocksFromMarkdown("# Title\n\nFirst\n\nLast");
  const target = blocks[1];
  const { blocks: next, copyId } = duplicateBlock(blocks, target.id);
  assert.equal(next.length, blocks.length + 1);
  assert.equal(next[2].id, copyId);
  assert.notEqual(copyId, target.id);
  assert.equal(next[2].md, target.md);
  assert.equal(new Set(next.map((b) => b.id)).size, next.length);
  assert.equal(duplicateBlock(blocks, "missing"), null);
});

test("duplicateBlock carries nested list items and deep-copies tables", () => {
  const list = blocksFromMarkdown("- a\n  - b\n- c");
  const { blocks: next } = duplicateBlock(list, list[0].id);
  assert.equal(blocksToMarkdown(next).trim(), "- a\n  - b\n- a\n  - b\n- c");
  const table = blocksFromMarkdown("| x | y |\n| - | - |\n| 1 | 2 |");
  const { blocks: withCopy, copyId } = duplicateBlock(table, table[0].id);
  const copy = withCopy.find((b) => b.id === copyId);
  copy.rows[0][0] = "changed";
  assert.equal(table[0].rows[0][0], "1");
});

import { backspaceAtStart, indentListItem, listLabels } from "../src/features/markdown/markdownBlocksModel.js";

test("lists: a nested numbered run starts at 1, not at the number it was split from", () => {
  const blocks = blocksFromMarkdown("1. a\n2. b\n3. c");
  const indented = indentListItem(blocks, blocks[1].id, 1);
  const labels = listLabels(indented);
  assert.deepEqual(indented.map((b) => labels.get(b.id)), ["1.", "1.", "2."]);
  assert.equal(roundTrip(blocksToMarkdown(indented)), "1. a\n  1. b\n2. c\n");
});

test("lists: removing the first numbered item restarts the rest at 1", () => {
  const blocks = blocksFromMarkdown("1. head\n2. x\n3. y");
  const res = backspaceAtStart(blocks, blocks[0].id);
  const labels = listLabels(res.blocks);
  assert.deepEqual(res.blocks.slice(1).map((b) => labels.get(b.id)), ["1.", "2."]);
});

test("lists: '- ' sub-lines of a paragraph become nested bullets under the numbered line", () => {
  const p = makeBlock("paragraph", { md: "Traditional approach:\n• Extract properties from image\n• IF yellow AND soft THEN ripe banana" });
  const out = convertBlock([p], p.id, { type: "li", ordered: true, number: 1 });
  assert.deepEqual(out.map((b) => [b.ordered, b.depth, b.md]), [
    [true, 0, "Traditional approach:"], [false, 1, "Extract properties from image"], [false, 1, "IF yellow AND soft THEN ripe banana"],
  ]);
});

test("several lines become one kind of list in one step, there and back", () => {
  const change = (md, spec) => { const blocks = blocksFromMarkdown(md); return blocksToMarkdown(convertBlocks(blocks, blocks.map((b) => b.id), spec)).trim(); };
  const number = { type: "li", ordered: true, checked: null }, bullet = { type: "li", ordered: false, checked: null }, todo = { type: "li", ordered: false, checked: false };
  assert.equal(change("- a\n- b\n  - c\n- d", number), "1. a\n2. b\n  1. c\n3. d");
  assert.equal(change("1. a\n2. b\n   1. c\n3. d", bullet), "- a\n- b\n  - c\n- d");
  assert.equal(change("- [x] a\n- [ ] b", number), "1. a\n2. b");
  assert.equal(change("# One\n\nTwo", todo), "- [ ] One\n- [ ] Two");
  assert.equal(change("1. a\n2. b", { type: "paragraph" }), "a\n\nb");
});

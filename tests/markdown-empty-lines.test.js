import test from "node:test";
import assert from "node:assert/strict";
import { blocksFromMarkdown, blocksToMarkdown, makeBlock, pasteBlocks } from "../src/features/markdown/markdownBlocksModel.js";

const strip = (blocks) => blocks.map(({ id, ...rest }) => rest);
const p = (md = "") => makeBlock("paragraph", { md });
const li = (md, extra) => makeBlock("li", { md, ...extra });
const quote = (md = "") => makeBlock("quote", { md });
const code = () => makeBlock("code", { code: "x\n\n\ny" });

test("empty lines survive saving and opening again, wherever they stand", () => {
  const pages = {
    between: [p("a"), p(), p(), p(), p("b")],
    ends: [p(), p(), p("a"), p(), p()],
    headings: [makeBlock("heading", { level: 1, md: "T" }), p(), makeBlock("heading", { level: 2, md: "U" }), p("a")],
    lists: [li("a"), p(), li("b"), li("c", { depth: 1 }), p(), p(), li("one", { ordered: true, number: 1 }), p(), li("two", { ordered: true, number: 2 })],
    code: [p("a"), p(), code(), p(), p(), code(), p()],
    codeAtTheEnd: [code(), p(), p()],
    line: [makeBlock("hr"), p(), makeBlock("table", { header: ["a", "b"], align: [undefined, undefined], rows: [["1", "2"]] }), p(), p("z")],
    quotes: [quote("a"), quote(), quote("b"), p(), quote("c"), quote()],
    emptyQuotes: [p("a"), quote(), quote(), quote("b"), quote("c"), p("d")],
    emptyItems: [makeBlock("heading", { level: 2 }), li("a"), li(""), li("", { checked: false }), p("z")],
    anchors: [p("a"), p(), { ...p("b"), anchor: "a1b2" }, p("c")],
  };
  for (const [name, page] of Object.entries(pages)) {
    const text = blocksToMarkdown(page);
    const again = blocksFromMarkdown(text);
    assert.deepEqual(strip(again), strip(page), `${name}: ${JSON.stringify(text)}`);
    assert.equal(blocksToMarkdown(again), text, name);
  }
});

test("a page without empty lines is written as before", () => {
  const text = "# T\n\na\n\n- b\n- c\n\n> d\n>\n> e\n\n```\nx\n```\n";
  assert.equal(blocksToMarkdown(blocksFromMarkdown(text)), text);
});

test("an empty line made with Shift+Enter stays, as an empty block", () => {
  for (const make of [p, quote]) assert.deepEqual(blocksFromMarkdown(blocksToMarkdown([make("a\n\nb")])).map((b) => b.md), ["a", "", "b"]);
});

test("blank lines around a paste are not pasted, those inside it are", () => {
  const cur = p();
  assert.deepEqual(pasteBlocks([cur], cur.id, "", "", "\n\na\n\n\nb\n\n\n").blocks.map((b) => b.md), ["a", "", "b"]);
});

test("spaces in front of a line survive, also four of them, before a dash, and in notes saved with ordinary spaces", () => {
  const page = [p("Header"), p(" Logo"), p("    Card"), p("  - not a list"), p("a\n   b"), li(" x"), p("a  b")];
  const text = blocksToMarkdown(page);
  assert.deepEqual(strip(blocksFromMarkdown(text)), strip(page));
  assert.equal(blocksToMarkdown(blocksFromMarkdown(text)), text);
  assert.doesNotMatch(text, /^ /m, "no other Markdown program reads it as code or drops it");
  assert.deepEqual(blocksFromMarkdown("Header\n\n Logo\n\n    Card\n").map((b) => b.md), ["Header", " Logo", "    Card"]);
});

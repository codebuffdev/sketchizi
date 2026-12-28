import test from "node:test";
import assert from "node:assert/strict";
import { closeTickBlock, codeBetweenTicks, makeBlock } from "../src/features/markdown/markdownBlocksModel.js";

const close = (list, at = list.length - 1) => {
  const blocks = list.map((item) => (typeof item === "string" ? makeBlock("paragraph", { md: item }) : item));
  const result = closeTickBlock(blocks, blocks[at].id, (id) => blocks.find((block) => block.id === id).md);
  return result && result.blocks.map((block) => (block.type === "code" ? { code: block.code } : block.md));
};

test("lines between two single backticks become one code block, with their blank lines and indents", () => {
  assert.deepEqual(close(["Text", "`(", "a", "", "  b", ")`"]), ["Text", { code: "(\na\n\n  b\n)" }, ""]);
  assert.deepEqual(close(["`", "a", "`"]), [{ code: "a" }, ""]);
  assert.deepEqual(close(["`a", "  `"]), [{ code: "a" }, ""]);
  assert.deepEqual(close(["`a", "b`", "", "After"], 1), [{ code: "a\nb" }, "", "After"]);
  assert.deepEqual(close(["`a", "const x = `y`;", "b`"]), [{ code: "a\nconst x = `y`;\nb" }, ""]);
});

test("everything else stays text", () => {
  assert.equal(close(["`"]), null);
  assert.equal(close(["`a`"]), null);
  assert.equal(close(["`", "`"]), null);
  assert.equal(close(["`a`", "b`"]), null); // that one is closed
  assert.equal(close(["```", "b`"]), null);
  assert.equal(close(["`a", makeBlock("heading", { level: 1, md: "Title" }), "b`"]), null);
  for (const line of ["b = `", "call(`", "[`"]) assert.equal(close(["`a", line]), null, line); // opens a text inside the code
  assert.equal(codeBetweenTicks("`one line`"), null);
  assert.equal(codeBetweenTicks("```\ncode\n```"), null);
});

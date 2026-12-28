import test from "node:test";
import assert from "node:assert/strict";
import { detectShortcutInFront, makeBlock } from "../src/features/markdown/markdownBlocksModel.js";

const front = (type, raw, extra = {}) => detectShortcutInFront(makeBlock(type, { md: "text", ...extra }), raw);

test("marks in front of a paragraph turn it into what they stand for", () => {
  assert.deepEqual(front("paragraph", "### "), { type: "heading", level: 3 });
  assert.equal(front("paragraph", "2.\u00a0").number, 2);
  assert.equal(front("paragraph", "> ").type, "quote");
  assert.equal(front("paragraph", "a - "), null);
});

test("a heading only changes its level; a list item becomes a heading, a task or the other kind of list", () => {
  assert.equal(front("heading", "## ", { level: 1 }).level, 2);
  for (const raw of ["1. ", "- ", "> "]) assert.equal(front("heading", raw, { level: 1 }), null, raw);
  const bullet = { ordered: false, checked: null };
  assert.equal(front("li", "# ", bullet).type, "heading");
  assert.equal(front("li", "[] ", bullet).checked, false);
  assert.equal(front("li", "1. ", bullet).ordered, true);
  assert.equal(front("li", "- ", bullet), null);
  assert.equal(front("quote", "# "), null);
});

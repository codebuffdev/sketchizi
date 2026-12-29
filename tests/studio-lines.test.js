import test from "node:test";
import assert from "node:assert/strict";
import { blockEnd, linesInWords } from "../src/features/devops/studioLines.js";

test("a block reaches to the bracket that closes it", () => {
  const sql = "CREATE TABLE a (\n  id INT,\n\n  n INT\n);\n\nCREATE TABLE b (id INT);\nCREATE INDEX i ON a (id);";
  assert.equal(blockEnd(sql, 0), 4);
  assert.equal(blockEnd(sql, 6), 6);
  assert.equal(blockEnd(sql, 1), 1);
});

test("a YAML block ends before the next key, a document before the next ---", () => {
  const yaml = "services:\n  web:\n    image: nginx\n    ports: [80]\n\n  api:\n    image: x\n---\nkind: Pod";
  assert.equal(blockEnd(yaml, 1), 3, "without the blank line after it");
  assert.equal(blockEnd(yaml, 5), 6);
  assert.equal(blockEnd(yaml, 0, { documents: true }), 6);
  assert.equal(blockEnd(yaml, 8, { documents: true }), 8);
  assert.equal(blockEnd("", 3), 3, "a line that is not there");
});

test("the lines are said counted from one", () => {
  assert.equal(linesInWords("orders", 31, 37), "orders, lines 32 to 38");
  assert.equal(linesInWords("", 4, 4), "Line 5");
});

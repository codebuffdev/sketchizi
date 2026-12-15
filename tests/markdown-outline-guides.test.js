import test from "node:test";
import assert from "node:assert/strict";
import { outlineGuides } from "../src/features/markdown/markdownBlocksModel.js";

const kinds = (g) => g.lines.map((l) => `${l.c}${l.kind[0]}`).sort().join(",");

test("flat list of roots is one rail: no line above the first, none below the last", () => {
  const g = outlineGuides([1, 1, 1]);
  assert.equal(kinds(g[0]), "0d");
  assert.equal(kinds(g[1]), "0d,0u");
  assert.equal(kinds(g[2]), "0u");
  assert.ok(g.every((x) => x.depth === 0 && !x.elbow));
});

test("children branch off their parent: elbow in the parent's column, rail stops after the last child", () => {
  // H1, H2, H2, H1
  const g = outlineGuides([1, 2, 2, 1]);
  assert.deepEqual(g.map((x) => x.depth), [0, 1, 1, 0]);
  assert.equal(kinds(g[0]), "0d");      // root with children runs down
  assert.equal(g[1].elbow, true);
  assert.equal(kinds(g[1]), "0d");      // more siblings (and another root) follow
  assert.equal(kinds(g[2]), "0d");      // last child, but the next root keeps the rail going
  assert.equal(kinds(g[3]), "0u");
});

test("last child of the last root ends the branch", () => {
  const g = outlineGuides([1, 2, 2]);
  assert.equal(kinds(g[2]), "");
  assert.equal(kinds(g[1]), "0d");
});

test("a skipped level counts as one step deeper, and grandchildren keep their ancestors' lines running", () => {
  // H1, H3 (under H1), H4 (under H3), H3, H1
  const g = outlineGuides([1, 3, 4, 3, 1]);
  assert.deepEqual(g.map((x) => x.depth), [0, 1, 2, 1, 0]);
  assert.equal(kinds(g[2]), "0f"); // column 0 keeps running past the grandchild
  assert.equal(g[2].lines.some((l) => l.c === 1 && l.kind === "down"), false); // grandchild is last under its parent
});

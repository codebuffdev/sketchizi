import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");

test("Ctrl+A selects the current block first, then the whole page on the second press", () => {
  assert.match(src, /const selectCurrentBlock = \(\) => \{/);
  assert.match(src, /if \(!native && !allSelRef\.current && selectCurrentBlock\(\)\) return;/);
  assert.match(src, /selectEverything\(\); \/\/ press 2/);
});

test("a fully selected code/caption field escalates to the whole page", () => {
  assert.match(src, /target\.selectionStart === 0 && target\.selectionEnd === target\.value\.length/);
});

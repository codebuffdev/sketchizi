import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyCanvasSpellcheck, SPELLCHECK_ENABLED } from "../src/features/canvas/nativeSpellcheck.js";

const makeRoot = () => {
  const attributes = new Map();
  const field = {
    spellcheck: false,
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
  };
  return { attributes, field, root: { querySelectorAll: () => [field] } };
};

test("native spellcheck is on for canvas text fields", () => {
  assert.equal(SPELLCHECK_ENABLED, true);
  const { root, attributes, field } = makeRoot();
  assert.equal(applyCanvasSpellcheck(root), 1);
  assert.equal(attributes.get("spellcheck"), "true");
  assert.equal(field.spellcheck, true);
  // A second pass (MutationObserver) must keep it on.
  assert.equal(applyCanvasSpellcheck(root), 1);
  assert.equal(attributes.get("spellcheck"), "true");
});

test("no spellcheck=false override remains on the canvas text editors", () => {
  for (const file of ["../src/features/canvas/nativeSpellcheck.js", "../src/features/canvas/textEditorRunsMirror.js"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /spellcheck\s*=\s*false|"spellcheck",\s*"false"/i);
  }
  assert.match(readFileSync(new URL("../index.html", import.meta.url), "utf8"), /<html[^>]*\blang="en"/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { applyCanvasSpellcheck, SPELLCHECK_ENABLED } from "../src/features/canvas/nativeSpellcheck.js";

const makeRoot = () => {
  const attributes = new Map();
  const field = { getAttribute: (name) => attributes.get(name) ?? null, setAttribute: (name, value) => attributes.set(name, value) };
  return { attributes, root: { querySelectorAll: () => [field] } };
};

test("spellcheck is always off on canvas text fields (no red squiggles)", () => {
  assert.equal(SPELLCHECK_ENABLED, false);
  const { root, attributes } = makeRoot();
  assert.equal(applyCanvasSpellcheck(root), 1);
  assert.equal(attributes.get("spellcheck"), "false");
  // A second pass (MutationObserver) must keep it off.
  assert.equal(applyCanvasSpellcheck(root), 1);
  assert.equal(attributes.get("spellcheck"), "false");
});

import test from "node:test";
import assert from "node:assert/strict";
import { iconStyleService, normalizeIconStyle } from "../iconStyleService.js";

test("unified service exposes classification, transformation, selection and reset operations", () => {
  assert.equal(typeof iconStyleService.classify, "function");
  assert.equal(typeof iconStyleService.getCapabilities, "function");
  assert.equal(typeof iconStyleService.applyStyle, "function");
  assert.equal(typeof iconStyleService.applyToSelection, "function");
  assert.equal(typeof iconStyleService.restoreOriginal, "function");
});

test("mode defaults supply usable colors while original remains unchanged", () => {
  assert.deepEqual(normalizeIconStyle({ mode: "original" }), { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(normalizeIconStyle({ mode: "monochrome" }).primaryColor, "#263238");
  assert.equal(normalizeIconStyle({ mode: "duotone" }).secondaryColor, "#16856b");
});

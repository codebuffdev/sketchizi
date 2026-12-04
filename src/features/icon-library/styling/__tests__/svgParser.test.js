import test from "node:test";
import assert from "node:assert/strict";
import { decodeSvgDataUrl, encodeSvgDataUrl, parseSvgMarkup } from "../svgParser.js";
test("encodes and decodes UTF-8 SVG data URLs", () => {
  const markup = '<svg xmlns="http://www.w3.org/2000/svg"><text>Sketchizi ✓</text></svg>';
  const encoded = encodeSvgDataUrl(markup);
  assert.ok(encoded.startsWith("data:image/svg+xml;base64,"));
  assert.equal(decodeSvgDataUrl(encoded), markup);
});
test("fails safely when structured XML parsing is unavailable", () => {
  if (typeof DOMParser === "undefined") assert.throws(() => parseSvgMarkup("<svg/>"), /Structured SVG parsing is unavailable/);
  else assert.equal(parseSvgMarkup('<svg xmlns="http://www.w3.org/2000/svg"/>').documentElement.localName, "svg");
});

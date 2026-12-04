import test from "node:test";
import assert from "node:assert/strict";
import { classifyIcon, isIconImageElement } from "../iconClassifier.js";
import { normalizeIconSource } from "../iconSourceRegistry.js";
test("recognizes icon metadata and reports SVG capabilities", () => {
  const element = { type: "image", customData: { diagramIcon: true, iconSource: "aws", iconId: "lambda" } };
  assert.equal(isIconImageElement(element), true);
  const result = classifyIcon(element, { mimeType: "image/svg+xml", dataURL: "data:image/svg+xml;base64,PHN2Zy8+" });
  assert.equal(result.source, "aws"); assert.equal(result.supportsDuotone, true);
});
test("classifies raster support conservatively", () => {
  const element = { type: "image", customData: { diagramIcon: true } };
  assert.equal(classifyIcon(element, { mimeType: "image/png" }).supportsTint, true);
  assert.equal(classifyIcon(element, { mimeType: "image/jpeg" }).supportsTint, false);
});
test("normalizes source aliases", () => {
  assert.equal(normalizeIconSource("aws-architecture"), "aws");
  assert.equal(normalizeIconSource("k8s"), "kubernetes");
  assert.equal(normalizeIconSource("Eraser.io"), "eraser");
});

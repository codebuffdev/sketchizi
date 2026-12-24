import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_SKETCHIZI_DOCUMENT_TITLE, getCanvasBrowserTitle } from "../src/features/files/documentTitle.js";

test("uses the default product title when the canvas is unnamed", () => {
  assert.equal(getCanvasBrowserTitle(""), DEFAULT_SKETCHIZI_DOCUMENT_TITLE);
  assert.equal(getCanvasBrowserTitle(null), DEFAULT_SKETCHIZI_DOCUMENT_TITLE);
  assert.equal(getCanvasBrowserTitle("Untitled drawing"), DEFAULT_SKETCHIZI_DOCUMENT_TITLE);
});

test("uses the canvas name in the browser tab title", () => {
  assert.equal(getCanvasBrowserTitle("AWS Architecture"), "AWS Architecture - Sketchizi");
});

test("trims whitespace from canvas names", () => {
  assert.equal(getCanvasBrowserTitle("  Kubernetes Cluster  "), "Kubernetes Cluster - Sketchizi");
});

test("a new visitor's first canvas shows what the site is, as in index.html", () => {
  assert.equal(getCanvasBrowserTitle("Canvas 1"), DEFAULT_SKETCHIZI_DOCUMENT_TITLE);
  assert.equal(getCanvasBrowserTitle("Canvas 2"), "Canvas 2 - Sketchizi");
  const title = readFileSync(new URL("../index.html", import.meta.url), "utf8").match(/<title>([^<]+)</)[1];
  assert.equal(title.replace("&amp;", "&"), DEFAULT_SKETCHIZI_DOCUMENT_TITLE);
});

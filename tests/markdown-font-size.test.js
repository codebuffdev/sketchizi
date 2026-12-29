import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MD_FONT_DEFAULT, MD_FONT_MAX, MD_FONT_MIN, clampFontSize, headingSizes, loadFontSize, saveFontSize, MD_FONT_STORAGE_KEY } from "../src/features/markdown/fontSize.js";

const css = readFileSync(new URL("../src/features/markdown/markdown-tab.css", import.meta.url), "utf8");

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; }, data };
}

test("sizes are clamped to a readable range and bad input falls back", () => {
  assert.equal(clampFontSize(25), 25);
  assert.equal(clampFontSize(2), MD_FONT_MIN);
  assert.equal(clampFontSize(500), MD_FONT_MAX);
  assert.equal(clampFontSize("abc"), MD_FONT_DEFAULT);
  assert.equal(clampFontSize(20.6), 21);
});

test("headings scale in proportion to the base size", () => {
  const at17 = headingSizes(17);
  const at25 = headingSizes(25);
  assert.equal(at25.h1, 55);
  assert.ok(at25.h1 > at17.h1 && at25.h2 > at17.h2 && at25.h3 > at17.h3);
  assert.ok(Math.abs(at25.h1 / 25 - at17.h1 / 17) < 0.01);
});

test("the size persists, and the default is not stored", () => {
  const storage = fakeStorage();
  saveFontSize(25, storage);
  assert.equal(storage.data[MD_FONT_STORAGE_KEY], "25");
  assert.equal(loadFontSize(storage), 25);
  saveFontSize(MD_FONT_DEFAULT, storage);
  assert.equal(MD_FONT_STORAGE_KEY in storage.data, false);
  assert.equal(loadFontSize(storage), MD_FONT_DEFAULT);
  assert.equal(loadFontSize({ getItem() { throw new Error("blocked"); } }), MD_FONT_DEFAULT);
});

test("the stylesheet derives text, headings, code and tables from --mdt-fs", () => {
  assert.match(css, /\.mdt-paper \{[^}]*font: var\(--mdt-fs, 17px\)\/1\.65/);
  assert.match(css, /\.mdt-paper h1 \{ font-size: 2\.2em;/);
  assert.match(css, /\.mdt-paper h2 \{ font-size: 1\.45em;/);
  assert.match(css, /\.mdt-paper table \{[^}]*calc\(var\(--mdt-fs, 17px\) \* 0\.94\)/);
  assert.match(css, /\.mdt-code pre \{[^}]*calc\(var\(--mdt-fs, 17px\) \* 0\.88\)/);
});

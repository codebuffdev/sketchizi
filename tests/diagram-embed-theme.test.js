import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildEmbedCode, parseEmbedCaption, parseEmbedCode, parseEmbedTheme, withEmbedCaption, withEmbedTheme } from "../src/features/links/embedPayload.js";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

test("an embed theme is one line after the address and is read back", () => {
  const code = withEmbedTheme(buildEmbedCode("sketchizi://tab/a", { svg: SVG, name: "Auth" }), "dark");
  assert.equal(code.split("\n")[0], "sketchizi://tab/a", "the address stays on line 1");
  assert.equal(parseEmbedTheme(code), "dark");
  assert.equal(parseEmbedCode(code).snapshot.svg, SVG, "the picture is untouched");
});

test("an old embed, an unknown value or a cleared theme means: follow the canvas", () => {
  assert.equal(parseEmbedTheme("sketchizi://tab/a\nname: X"), "");
  assert.equal(parseEmbedTheme("sketchizi://tab/a\ntheme: purple"), "");
  assert.equal(withEmbedTheme(withEmbedTheme("sketchizi://tab/a", "light"), ""), "sketchizi://tab/a");
  assert.equal(withEmbedTheme(withEmbedTheme("sketchizi://tab/a", "light"), "dark").match(/theme:/g).length, 1, "never duplicated");
});

test("the theme and the caption survive each other", () => {
  const code = withEmbedCaption(withEmbedTheme("sketchizi://tab/a", "dark"), "Figure 1");
  assert.equal(parseEmbedTheme(code), "dark");
  assert.equal(parseEmbedCaption(withEmbedTheme(code, "light")), "Figure 1");
});

test("the embed passes its theme to the picture, to the Notion export and to the toolbar", () => {
  const view = readFileSync(new URL("../src/features/links/DiagramView.jsx", import.meta.url), "utf8");
  const picture = readFileSync(new URL("../src/features/links/diagramPicture.js", import.meta.url), "utf8");
  const tab = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  assert.match(view, /exportWithDarkMode: dark/);
  assert.match(view, /className="sk-diagram-theme"/);
  assert.match(picture, /parseEmbedTheme\(code\)/, "Notion and HTML export draw the picture in the chosen theme");
  assert.match(tab, /onThemeChange=\{setTheme\}/);
});

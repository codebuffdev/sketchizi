import test from "node:test";
import assert from "node:assert/strict";
import { buildEmbedCode, parseEmbedCaption, parseEmbedCode, withEmbedCaption } from "../src/features/links/embedPayload.js";
import { diagramHtml } from "../src/features/links/diagramExport.js";
import { collectCanvasCandidates } from "../src/features/notion/notionSnapshot.js";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';

test("a caption is stored as one line after the address and read back", () => {
  const code = withEmbedCaption(buildEmbedCode("sketchizi://tab/a", { svg: SVG, name: "Auth" }), "Figure 1: token bucket");
  assert.equal(code.split("\n")[0], "sketchizi://tab/a", "the address stays on line 1");
  assert.equal(parseEmbedCaption(code), "Figure 1: token bucket");
  assert.equal(parseEmbedCode(code).snapshot.svg, SVG, "the picture is untouched");
});

test("line breaks are flattened, a blank caption removes the line, old embeds have none", () => {
  assert.equal(parseEmbedCaption(withEmbedCaption("sketchizi://tab/a", "two\nlines")), "two lines");
  assert.equal(withEmbedCaption(withEmbedCaption("sketchizi://tab/a", "x"), "  "), "sketchizi://tab/a");
  assert.equal(parseEmbedCaption("sketchizi://tab/a\nname: X"), "");
});

test("the caption is used in HTML export and as the Notion picture name", () => {
  const code = withEmbedCaption(buildEmbedCode("static", { svg: SVG, name: "Canvas 1" }), "Rate limiter overview");
  assert.match(diagramHtml(code, { svg: SVG, name: "Canvas 1" }), /<figcaption>Rate limiter overview<\/figcaption>/);
  const md = "```sketchizi-diagram\n" + code + "\n```";
  assert.equal(collectCanvasCandidates(md, [])[0].name, "Rate limiter overview");
});

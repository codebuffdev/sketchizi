import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMarkdownBlocks } from "../src/features/markdown/markdownDocModel.js";
import { markdownToNotion } from "../src/features/markdown/notionExport.js";
import { buildEmbedCode } from "../src/features/links/embedPayload.js";
import { collectDiagramCodes, diagramFileBase, diagramHtml } from "../src/features/links/diagramExport.js";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20" viewBox="0 0 40 20"><rect width="40" height="20"/></svg>';
const ADDRESS = "sketchizi://tab/canvas-1797344602343";
const PAGE = `# Notes\n\nText.\n\n\`\`\`sketchizi-diagram\n${ADDRESS}\n\`\`\`\n\n> \`\`\`sketchizi-diagram\nstatic\n> \`\`\`\n`;

test("embeds are found by fence body, once each", () => {
  assert.deepEqual(collectDiagramCodes(parseMarkdownBlocks(`${PAGE}\n\`\`\`sketchizi-diagram\n${ADDRESS}\n\`\`\``)).slice(0, 1), [ADDRESS]);
});

test("notion: a diagram becomes a named placeholder and its picture is handed back, never the address", () => {
  const pictures = new Map([[ADDRESS, { svg: SVG, name: "Auth flow" }]]);
  const res = markdownToNotion(`# T\n\n\`\`\`sketchizi-diagram\n${ADDRESS}\n\`\`\`\n`, { pictures });
  assert.ok(!res.markdown.includes("sketchizi://"));
  assert.match(res.markdown, /\[Diagram 1: Auth flow \(diagram-1-auth-flow\.png\)\]/);
  assert.deepEqual(res.diagrams.map((d) => [d.label, d.fileBase, d.svg]), [["Auth flow", "diagram-1-auth-flow", SVG]]);
});

test("notion: a diagram with no picture says so, and the base64 copy never leaks", () => {
  const code = buildEmbedCode(ADDRESS, { svg: SVG, name: "X" });
  const res = markdownToNotion(`\`\`\`sketchizi-diagram\n${code}\n\`\`\`\n`);
  assert.ok(!res.markdown.includes("svg:") && !res.markdown.includes("sketchizi://"));
  assert.match(res.markdown, /picture unavailable/);
  assert.equal(res.missingDiagrams, 1);
});

test("html: the picture is inlined as a data-URI image, with a caption", () => {
  const html = diagramHtml(ADDRESS, { svg: SVG, name: "Auth <flow>" }, 1);
  assert.match(html, /<figure class="diagram"><img src="data:image\/svg\+xml/);
  assert.match(html, /alt="Auth &lt;flow&gt;"/);
  assert.ok(!html.includes("sketchizi://"));
});

test("html: no picture gives a note, not the address", () => {
  const html = diagramHtml(ADDRESS, null, 2);
  assert.match(html, /Diagram unavailable: Diagram 2/);
  assert.ok(!html.includes("sketchizi://"));
});

test("file names are safe", () => {
  assert.equal(diagramFileBase("Auth flow / v2!", 3), "diagram-3-auth-flow-v2");
  assert.equal(diagramFileBase("", 1), "diagram-1");
});

test("the Markdown tab resolves pictures before exporting HTML and Notion", () => {
  const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  assert.match(src, /markdownToHtmlDocument\(docRef\.current\.title, text, fontSize, pictures\)/);
  assert.match(src, /const pictures = await embedPictures\(text\)/);
  assert.match(src, /markdownToNotionHtml\(text, \{ pictures, pngs \}\)/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import {
  STATIC_ADDRESS, buildEmbedCode, parseEmbedCaption, parseEmbedCode, parseEmbedFrom, parseEmbedTheme, withEmbedCaption, withEmbedFrom, withEmbedTheme,
} from "../src/features/links/embedPayload.js";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" width="40" height="20"><style>@font-face{font-family:Excalifont}</style><text font-family="Excalifont">Hi</text></svg>';
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("freezing keeps the canvas it came from; the caption and theme survive", () => {
  const live = withEmbedTheme(withEmbedCaption(buildEmbedCode("sketchizi://tab/canvas-9", { svg: SVG, name: "Rate limiter" }), "Figure 1"), "dark");
  // What DiagramEmbedBlock.freeze writes: static address + picture, caption and theme re-applied, origin remembered.
  const frozen = withEmbedFrom(withEmbedTheme(withEmbedCaption(buildEmbedCode(STATIC_ADDRESS, parseEmbedCode(live).snapshot), parseEmbedCaption(live)), parseEmbedTheme(live)), "sketchizi://tab/canvas-9");
  assert.equal(parseEmbedCode(frozen).address, STATIC_ADDRESS);
  assert.equal(parseEmbedFrom(frozen), "sketchizi://tab/canvas-9");
  assert.equal(parseEmbedCaption(frozen), "Figure 1");
  assert.equal(parseEmbedTheme(frozen), "dark");
  assert.equal(parseEmbedCode(frozen).snapshot.svg, SVG);
  // Changing the caption later keeps the origin.
  assert.equal(parseEmbedFrom(withEmbedCaption(frozen, "Figure 2")), "sketchizi://tab/canvas-9");
});

test("unfreezing follows a canvas again and forgets the origin line", () => {
  const frozen = withEmbedFrom(buildEmbedCode(STATIC_ADDRESS, { svg: SVG, name: "Rate limiter" }), "sketchizi://tab/canvas-9");
  const relinked = withEmbedFrom(buildEmbedCode("sketchizi://tab/canvas-9", parseEmbedCode(frozen).snapshot), "");
  assert.equal(parseEmbedCode(relinked).address, "sketchizi://tab/canvas-9");
  assert.equal(parseEmbedFrom(relinked), "");
  assert.ok(!relinked.includes("from:"));
});

test("an older frozen diagram (no origin) and junk origins are handled", () => {
  assert.equal(parseEmbedFrom(buildEmbedCode(STATIC_ADDRESS, { svg: SVG })), "");
  assert.equal(parseEmbedFrom(withEmbedFrom("static", "javascript:alert(1)")), "");
});

test("the diagram block remembers the origin on freeze and offers Unfreeze / Edit as canvas", () => {
  const tab = read("../src/features/markdown/MarkdownTab.jsx");
  const view = read("../src/features/links/DiagramView.jsx");
  assert.match(tab, /const freeze = \(picture\) => ops\.setCode\(block\.id, \{ code: withEmbedFrom\(rebuild\(STATIC_ADDRESS, picture\)/);
  assert.match(tab, /origin=\{origin\} onRelink=\{relink\}/);
  assert.match(view, />Unfreeze<\/button>/);
  assert.match(view, /const id = await host\.openSvgAsCanvas\(picture, \{ asCopy: false \}\);\s*if \(id\) onRelink\(buildLinkAddress\(id\)\);/);
});

test("enlarge draws the diagram inline, so its hand-drawn fonts are kept", async () => {
  const view = read("../src/features/links/DiagramView.jsx");
  assert.match(view, /<ImageLightbox svg=\{picture\.svg\}/);
  assert.ok(!view.includes("svgToDataUri"), "no <img> data URI for diagrams");
  register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const { default: ImageLightbox } = await import("../src/features/markdown/ImageLightbox.jsx");
  const html = renderToString(React.createElement(ImageLightbox, { svg: SVG, alt: "Rate limiter", fill: true, onClose() {} }));
  assert.match(html, /class="mdt-lightbox-svg"/);
  assert.match(html, /<svg[^>]*>.*font-family="Excalifont"/s);
  assert.ok(!html.includes("<img"), "drawn inline, not as an image");
});

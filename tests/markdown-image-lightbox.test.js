import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const tab = read("../src/features/markdown/MarkdownTab.jsx");
const lightbox = read("../src/features/markdown/ImageLightbox.jsx");
const css = read("../src/features/markdown/markdown-tab.css");

test("double-clicking any picture in the document opens the image pop-over", () => {
  assert.match(tab, /import ImageLightbox from "\.\/ImageLightbox\.jsx"/);
  const handler = tab.slice(tab.indexOf("onDoubleClick={(event) => {"), tab.indexOf("{blocks.map((block) => ("));
  assert.match(handler, /event\.target\.closest\("img"\)/);
  assert.match(handler, /setLightbox\(\{ src: img\.currentSrc \|\| img\.src, alt: img\.getAttribute\("alt"\) \|\| "" \}\)/);
  assert.match(tab, /\{lightbox && <ImageLightbox src=\{lightbox\.src\} alt=\{lightbox\.alt\} onClose=\{closeLightbox\} \/>\}/);
});

test("the pop-over is a labelled modal dialog that Esc, the close button and the backdrop all dismiss", () => {
  assert.match(lightbox, /role="dialog" aria-modal="true"/);
  assert.match(lightbox, /event\.key !== "Escape"/);
  assert.match(lightbox, /event\.stopPropagation\(\)/, "Esc must not also leave Zen mode / close panels behind it");
  assert.match(lightbox, /aria-label="Close image preview"/);
  assert.match(lightbox, /event\.target === event\.currentTarget/);
  assert.match(lightbox, /previous\.focus/, "focus returns to where it was");
});

test("the picture fits the window by default and toggles to actual size on click", () => {
  assert.match(css, /\.mdt-lightbox-stage img \{[^}]*max-height: calc\(100vh - 120px\)/);
  assert.match(css, /\.mdt-lightbox-stage\.is-actual img \{ max-width: none; max-height: none;/);
  assert.match(lightbox, /setActualSize\(\(value\) => !value\)/);
});

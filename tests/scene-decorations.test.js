import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decorationOverflow, decorationsMarkup, hasDecorations } from "../src/features/export/sceneDecorations.js";
import { fitScale } from "../src/features/export/sceneExport.js";
import { createSvgContext, splitColor } from "../src/features/export/svgContext.js";

const measureText = (font, text) => ({ width: String(text).length * 10, fontBoundingBoxAscent: 16, fontBoundingBoxDescent: 4 });
// The rich text painter measures with a canvas of its own.
globalThis.document = { createElement: () => ({ getContext: () => ({ measureText: (text) => measureText("", text) }) }) };

const base = { x: 0, y: 0, width: 100, height: 60, angle: 0, opacity: 100, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", roughness: 0, seed: 1, isDeleted: false };
const grid = (extra = {}) => ({ ...base, id: "g", type: "rectangle", customData: { gridFill: { color: "#1971c2", gap: 20, weight: 2 } }, ...extra });
const text = (value, customData, extra = {}) => ({ ...base, id: "t", type: "text", text: value, originalText: value, width: value.length * 10, height: 25, fontSize: 20, fontFamily: 5, lineHeight: 1.25, textAlign: "left", customData, ...extra });
const markup = (elements, options = {}) => decorationsMarkup(elements, { measureText, ...options });

test("plain scenes have nothing to add, so their export stays exactly as it was", () => {
  assert.equal(hasDecorations([{ ...base, id: "a", type: "rectangle" }, text("plain")]), false);
  assert.equal(markup([{ ...base, id: "a", type: "rectangle" }, text("plain")]), "");
  assert.equal(hasDecorations([grid({ isDeleted: true })]), false);
});

test("a grid fill is exported as lines clipped to the shape", () => {
  const svg = markup([grid()]);
  assert.match(svg, /<clipPath id="(sk-grid-clip-\w+)"><rect x="0" y="0" width="100" height="60"\/><\/clipPath>/);
  assert.match(svg, /stroke="#1971c2" stroke-width="2"/);
  assert.equal((svg.match(/M[-\d.]+ [-\d.]+L/g) || []).length, 3 + 5); // 3 rows and 5 columns at gap 20
  assert.ok(!svg.includes("<mask"));
});

test("text and opaque shapes above a grid stay readable; shapes below or elsewhere do not cut it", () => {
  const label = text("hi", undefined, { x: 20, y: 20 });
  assert.match(markup([grid(), label]), /<mask .*fill="#000"/);
  assert.ok(!markup([label, grid()]).includes("<mask"));
  assert.ok(!markup([grid(), { ...label, x: 900 }]).includes("<mask"));
});

test("rich runs keep their color, bold and strikethrough", () => {
  const svg = markup([text("bold red plain", { richRuns: [{ text: "bold ", bold: true }, { text: "red ", color: "#e03131", strike: true }, { text: "plain" }] })]);
  assert.match(svg, /font-family="Excalifont, sans-serif"/);
  assert.match(svg, /fill="none" stroke="#1e1e1e" stroke-width="0.9"[^>]*>bold /); // bold is a stroke, so widths do not change
  assert.match(svg, /fill="#e03131">red /);
  assert.match(svg, /<path d="M50 [\d.]+L90 [\d.]+" fill="none" stroke="#e03131"/);
  assert.ok(!svg.includes(">plain<")); // plain runs are left to Excalidraw
});

test("rectangle names are exported above the shape, shortened like on screen, and escaped", () => {
  const named = (title, extra) => ({ ...base, id: "r", type: "rectangle", customData: { sketchiziRectangleTitle: title }, ...extra });
  assert.match(markup([named("A & <B>")]), /<text x="13" y="-15.5"[^>]*font-weight="600"[^>]*>A &amp; &lt;B&gt;<\/text>/);
  assert.match(markup([named("x".repeat(80))]), />x{23}…<\/text>/);
  assert.match(markup([named("Dark")], { background: "#12141c" }), /fill="#f1f3f5"/);
  assert.equal(hasDecorations([named("Paper", { customData: { sketchiziRectangleTitle: "Paper", sketchiziPagePaper: true } })]), false);
});

test("the picture grows for titles and badges at its edge, and only then", () => {
  const bounds = { minX: 0, minY: 0, maxX: 400, maxY: 60 };
  assert.equal(decorationOverflow([grid()], bounds), 0);
  assert.equal(decorationOverflow([{ ...base, id: "r", type: "rectangle", customData: { sketchiziRectangleTitle: "API" } }], bounds), 33);
  assert.equal(decorationOverflow([text("wide", { badge: { color: "#10b981" } }, { fontSize: 60, height: 60 })], bounds), 30);
});

test("dark exports map every color, and the same drawing always gives the same markup", () => {
  const scene = [grid(), text("red", { richRuns: [{ text: "red", color: "#e03131" }] }, { x: 20, y: 20 })];
  const dark = markup(scene, { mapColor: () => "#abcdef" });
  assert.ok(dark.includes('stroke="#abcdef"') && dark.includes('fill="#abcdef"'));
  assert.ok(!dark.includes("#1971c2") && !dark.includes("#e03131"));
  assert.equal(markup(scene), markup(scene)); // embeds compare pictures to decide whether to save the document
});

test("the SVG context writes corners, alpha colors and nested state", () => {
  const ctx = createSvgContext({ measureText });
  ctx.save(); ctx.translate(5, 6); ctx.globalAlpha = 0.5; ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
  ctx.beginPath(); ctx.moveTo(4, 0); ctx.arcTo(20, 0, 20, 10, 4); ctx.closePath(); ctx.fill();
  ctx.restore(); ctx.fillRect(0, 0, 1, 1);
  assert.equal(ctx.toMarkup(), '<g transform="translate(5 6)"><path d="M4 0L16 0A4 4 0 0 1 20 4Z" fill="#10b981" fill-opacity="0.12" opacity="0.5"/></g>'
    + '<g><rect x="0" y="0" width="1" height="1" fill="#000000"/></g>');
  assert.deepEqual(splitColor("#11223380").color, "#112233");
});

test("every picture path goes through the shared export", () => {
  for (const file of ["features/export/quickCanvasExport.js", "components/app/ExportStudioModal.jsx", "features/links/diagramPicture.js", "features/links/DiagramView.jsx"]) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.match(source, /exportSceneTo(Svg|Blob|Png)/, file);
    assert.doesNotMatch(source, /\bexportTo(Svg|Blob)\b/, file);
  }
});

test("a PNG is drawn at the requested scale, reduced only when no browser could encode it", () => {
  assert.equal(fitScale(1000, 800, 3), 3);
  assert.equal(fitScale(10000, 100, 2), 1.6384);
  assert.ok(fitScale(12000, 12000, 3) * 12000 <= 16384);
  const studio = readFileSync(new URL("../src/components/app/ExportStudioModal.jsx", import.meta.url), "utf8");
  assert.match(studio, /exportSceneToPng\(\{[^}]*scale: value \}\)/);
});

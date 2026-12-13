import test from "node:test";
import assert from "node:assert/strict";
import { SKETCH_CATEGORIES, SKETCH_GLYPHS, SKETCH_ICON_NAMES } from "../sketchGlyphs.js";
import { SKETCH_DEFAULT_STROKE, clampSketchStrokeWidth, sketchIconDataUrl, sketchIconSvg } from "../sketchIconSvg.js";
import { sketchCategoryCounts, sketchIcons } from "../sketchIconCatalog.js";
import { parseAndSanitizeSvg } from "../../styling/svgParser.js";
import { normalizeSvgTree, resolvePaint } from "../../styling/svgNormalizer.js";
import { recolorSvgDuotone } from "../../styling/svgDuotoneEngine.js";
import { recolorSvgMonochrome } from "../../styling/svgRecolorEngine.js";
import { DEFAULT_ICON_STYLE, normalizeIconStyle, normalizeStrokeWidth } from "../../styling/iconStylePresets.js";
import { isEssentialIconData, isSketchIconData, isStyleableIconData, sourceForCatalogIcon, buildIconMetadata } from "../../styling/iconSourceRegistry.js";
import { getIconTargetKind } from "../../styling/iconClassifier.js";
import { applyIconStyleToSelection } from "../../styling/iconCanvasAdapter.js";
import { activeStrokeWidthPreset, shownStrokeWidth, strokeWidthPatch } from "../../styling/iconInspectorModel.js";
import { dataUrlToText, readIconStyle } from "../../styling/iconStylePersistence.js";
import { styleArtwork } from "../../styling/iconStyleService.js";
import { CAPTURE, createFakeApi, imageEl, svgFile } from "../../styling/__tests__/fakeApi.js";
import { sourceLabel, iconMetaLine, resolveDisplayedIcons, getSubcategoryOptions, getActiveCollectionTitle } from "../../iconPanelUtils.js";

const REQUIRED = ["laptop", "build", "test", "image", "registry", "deploy", "serve", "users",
  "idea", "question", "insight", "hypothesis", "cluster", "link", "database", "server", "cloud", "branch", "warning", "note"];

const sketchEl = (id, fileId, extra = {}) => imageEl(id, fileId, {
  diagramIcon: true, iconId: "sketch-cloud", iconName: "Cloud", iconCategory: "Sketch",
  ...buildIconMetadata(sketchIcons.find((i) => i.id === "sketch-cloud"), "svg"), ...extra,
});
const run = (api, ids, style) => applyIconStyleToSelection({ api, selectedElements: ids.map((id) => api.byId(id)), style, ...CAPTURE, now: 5000, random: () => 0.5 });
const strokeWidths = (svg) => [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => Number(m[1]));

test("glyph set covers the spec and every glyph is made of allowed, valid primitives", () => {
  for (const name of REQUIRED) assert.ok(SKETCH_GLYPHS[name], `missing glyph ${name}`);
  assert.equal(SKETCH_ICON_NAMES.length, new Set(SKETCH_ICON_NAMES).size);
  for (const name of SKETCH_ICON_NAMES) {
    const glyph = SKETCH_GLYPHS[name];
    assert.ok(SKETCH_CATEGORIES.includes(glyph.category), `${name} category`);
    assert.ok(glyph.aliases.length >= 3, `${name} needs search aliases`);
    assert.ok(glyph.shapes.length >= 1);
    for (const [tag, attrs] of glyph.shapes) {
      assert.ok(tag === "path" || tag === "circle", `${name}: ${tag}`);
      if (tag === "path") assert.match(attrs.d, /^M/, `${name} path starts with a moveto`);
    }
  }
});

test("standalone SVG passes the sanitiser untouched and is fully recolourable", () => {
  for (const name of SKETCH_ICON_NAMES) {
    const svg = sketchIconSvg(name);
    const parsed = parseAndSanitizeSvg(svg);
    assert.ok(parsed.ok, `${name}: ${parsed.reason}`);
    assert.deepEqual(parsed.warnings, [], `${name} must not use any attribute the sanitiser drops`);
    const normalized = normalizeSvgTree(parsed.root);
    assert.ok(normalized.ok);
    const resolved = resolvePaint(normalized.root);
    assert.equal(resolved.unsupported, null);
    assert.ok(resolved.shapes.length >= 1);
    for (const shape of resolved.shapes) {
      assert.equal(shape.fill.kind, "none", `${name} never manufactures a fill`);
      assert.equal(shape.stroke.kind, "color");
    }
    const mono = recolorSvgMonochrome(svg, "#10b981");
    assert.ok(mono.ok, `${name}: ${mono.reason}`);
    assert.ok(!mono.svg.includes(SKETCH_DEFAULT_STROKE.slice(1)) || mono.svg.includes("#10b981"));
  }
  assert.equal(sketchIconSvg("nope"), null);
  assert.equal(sketchIconDataUrl("nope"), null);
});

test("stroke weight is clamped to [1, 4] in quarter steps", () => {
  assert.equal(clampSketchStrokeWidth(0.2), 1);
  assert.equal(clampSketchStrokeWidth(99), 4);
  assert.equal(clampSketchStrokeWidth(2.13), 2.25);
  assert.equal(clampSketchStrokeWidth("abc"), 2);
  assert.match(sketchIconSvg("cloud", { strokeWidth: 3 }), /stroke-width="3"/);
  assert.match(sketchIconSvg("cloud", { color: "#abcdef" }), /stroke="#abcdef"/);
});

test("catalog entries are unique, prefixed and searchable, and do not collide with other libraries", () => {
  assert.equal(sketchIcons.length, SKETCH_ICON_NAMES.length);
  assert.equal(new Set(sketchIcons.map((i) => i.id)).size, sketchIcons.length);
  for (const icon of sketchIcons) {
    assert.match(icon.id, /^sketch-/);
    assert.equal(icon.source, "sketch");
    assert.equal(icon.category, "Sketch");
    assert.equal(sourceForCatalogIcon(icon), "sketch");
    assert.match(dataUrlToText(icon.src) ?? decodeURIComponent(icon.src.split(",")[1]), /^<svg /);
  }
  assert.equal(Object.values(sketchCategoryCounts).reduce((a, b) => a + b, 0), sketchIcons.length);
  assert.deepEqual(sketchIcons.filter((i) => i.sketchCategory === "Thinking").map((i) => i.name).sort(), ["Hypothesis", "Idea", "Insight", "Note", "Question"]);
});

test("picker: Sketch is its own collection with category filter and search", () => {
  assert.equal(sourceLabel(sketchIcons[0]), "Sketch");
  assert.match(iconMetaLine(sketchIcons[0]), /^Sketch · (Pipeline|Diagram|Thinking)$/);
  assert.equal(getActiveCollectionTitle("sketch"), "Sketch");
  const base = { activeSource: "sketch", sketchIcons, visibleIcons: [] };
  assert.equal(resolveDisplayedIcons({ ...base, search: "" }).length, sketchIcons.length);
  const pipeline = resolveDisplayedIcons({ ...base, search: "", activeSketchCategory: "Pipeline" });
  assert.equal(pipeline.length, sketchCategoryCounts.Pipeline);
  assert.ok(pipeline.every((i) => i.sketchCategory === "Pipeline"));
  assert.equal(resolveDisplayedIcons({ ...base, search: "lightbulb" })[0].id, "sketch-idea");
  assert.equal(resolveDisplayedIcons({ ...base, search: "docker" })[0].id, "sketch-image");
  assert.equal(getSubcategoryOptions({ activeSource: "sketch", sketchCategories: SKETCH_CATEGORIES, sketchCategoryCounts }).length, 3);
});

test("eligibility: Sketch joins Essential as styleable; every other library stays excluded", () => {
  const sketch = { iconMetadata: { schemaVersion: 1, source: "sketch", iconId: "sketch-cloud", format: "svg" } };
  assert.equal(isStyleableIconData(sketch), true);
  assert.equal(isSketchIconData(sketch), true);
  assert.equal(isEssentialIconData(sketch), false, "the narrow Essential check is unchanged");
  assert.equal(isStyleableIconData({ iconSource: "sketch", diagramIcon: true }), true, "legacy field");
  assert.equal(isStyleableIconData({ iconMetadata: { source: "eraser" } }), true);
  assert.equal(isSketchIconData({ iconMetadata: { source: "eraser" } }), false);
  for (const source of ["aws", "kubernetes", "networking", "uml", "mindmap", "custom", "system-design"]) {
    assert.equal(isStyleableIconData({ iconMetadata: { source } }), false, source);
  }
  assert.equal(isStyleableIconData({ iconId: "sketch-cloud", diagramIcon: true }), false, "an id prefix alone never grants eligibility");
  assert.equal(getIconTargetKind(sketchEl("s", "f")), "image");
  assert.equal(getIconTargetKind(sketchEl("t", "f", { editableTemplate: true, iconMetadata: undefined, iconSource: "sketch" })), null);
});

test("style schema: strokeWidth is additive, clamped, and dropped in Original", () => {
  assert.deepEqual(normalizeIconStyle(DEFAULT_ICON_STYLE), DEFAULT_ICON_STYLE, "legacy styles round-trip unchanged");
  assert.deepEqual(Object.keys(normalizeIconStyle({ mode: "monochrome", primaryColor: "#fff" })).sort(), ["mode", "opacity", "primaryColor", "secondaryColor"]);
  assert.equal(normalizeIconStyle({ mode: "monochrome", strokeWidth: 9 }).strokeWidth, 4);
  assert.equal(normalizeIconStyle({ mode: "monochrome", strokeWidth: 0 }).strokeWidth, 1);
  assert.equal("strokeWidth" in normalizeIconStyle({ mode: "monochrome", strokeWidth: "x" }), false);
  assert.equal("strokeWidth" in normalizeIconStyle({ mode: "original", strokeWidth: 3 }), false);
  assert.equal(normalizeStrokeWidth(null), null);
});

test("engine: strokeWidth re-weights every stroked shape (mono and duotone) and rejects bad values", () => {
  const svg = sketchIconSvg("database");
  const mono = recolorSvgMonochrome(svg, "#0d9488", { strokeWidth: 3 });
  assert.ok(mono.ok);
  const widths = strokeWidths(mono.svg);
  assert.ok(widths.length >= 4 && widths.every((w) => w === 3 || w === 2), "root keeps 2, every shape is 3");
  assert.equal(widths.filter((w) => w === 3).length, SKETCH_GLYPHS.database.shapes.length);
  const duo = recolorSvgDuotone(svg, "#10b981", "#334155", { strokeWidth: 1.5 });
  assert.ok(duo.ok && strokeWidths(duo.svg).includes(1.5));
  assert.equal(recolorSvgMonochrome(svg, "#0d9488", { strokeWidth: -1 }).ok, false);
  assert.equal(recolorSvgMonochrome(svg, "#0d9488", { strokeWidth: 99 }).ok, false);
  const plain = recolorSvgMonochrome(svg, "#0d9488");
  assert.deepEqual(strokeWidths(plain.svg), strokeWidths(svg), "no width option leaves weights as authored");
  const fillOnly = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10H0z" fill="#112233"/></svg>`;
  assert.equal(strokeWidths(recolorSvgMonochrome(fillOnly, "#fff", { strokeWidth: 3 }).svg).length, 0, "fill-only artwork never gains an outline");
});

test("styleArtwork: colour + weight come from the ORIGINAL and Original mode is untouched", async () => {
  const svg = sketchIconSvg("link");
  const out = await styleArtwork({ format: "svg", svg }, { mode: "monochrome", primaryColor: "#f59e0b", strokeWidth: 2.5 });
  assert.ok(out.ok);
  assert.match(out.content, /stroke="#f59e0b"/);
  assert.ok(strokeWidths(out.content).includes(2.5));
  assert.equal((await styleArtwork({ format: "svg", svg }, { mode: "original", strokeWidth: 3 })).unchanged, true);
});

test("canvas: restyling a Sketch icon changes colour and weight, undoes, and resets to the original file", async () => {
  const svg = sketchIconSvg("cloud");
  const api = createFakeApi({ elements: [sketchEl("c1", "file-orig")], files: { "file-orig": svgFile("file-orig", svg) } });
  const styled = await run(api, ["c1"], { mode: "monochrome", primaryColor: "#38bdf8", strokeWidth: 3 });
  assert.equal(styled.committed, true);
  const el = api.byId("c1");
  assert.notEqual(el.fileId, "file-orig");
  const text = dataUrlToText(api.getFiles()[el.fileId].dataURL);
  assert.match(text, /stroke="#38bdf8"/);
  assert.ok(strokeWidths(text).includes(3));
  assert.equal(readIconStyle(el.customData).strokeWidth, 3);
  assert.equal(el.customData.iconOriginal.fileId, "file-orig", "the original artwork stays embedded");

  // a later weight-only change re-derives from the ORIGINAL (never from already-styled output)
  const lighter = await run(api, ["c1"], { ...readIconStyle(api.byId("c1").customData), strokeWidth: 1.5 });
  assert.equal(lighter.committed, true);
  const t2 = dataUrlToText(api.getFiles()[api.byId("c1").fileId].dataURL);
  assert.ok(strokeWidths(t2).includes(1.5) && !strokeWidths(t2).includes(3));

  api.undo();
  assert.equal(readIconStyle(api.byId("c1").customData).strokeWidth, 3);

  const reset = await run(api, ["c1"], { mode: "original" });
  assert.equal(reset.committed, true);
  assert.equal(api.byId("c1").fileId, "file-orig");
  assert.equal("strokeWidth" in readIconStyle(api.byId("c1").customData), false);
});

test("canvas: AWS / imported images next to a Sketch icon are never touched", async () => {
  const svg = sketchIconSvg("server");
  const aws = imageEl("a1", "aws-file", { diagramIcon: true, iconId: "aws-lambda", iconMetadata: { schemaVersion: 1, source: "aws", iconId: "aws-lambda", format: "svg" } });
  const api = createFakeApi({ elements: [sketchEl("s1", "f1"), aws], files: { f1: svgFile("f1", svg), "aws-file": svgFile("aws-file", svg) } });
  await run(api, ["s1", "a1"], { mode: "monochrome", primaryColor: "#f87171", strokeWidth: 2 });
  assert.equal(api.byId("a1").fileId, "aws-file");
  assert.notEqual(api.byId("s1").fileId, "f1");
});

test("inspector model: weight patch keeps the ink colour when leaving Original; presets stay in sync", () => {
  assert.deepEqual(strokeWidthPatch({ mode: "original" }, 3), { mode: "monochrome", primaryColor: SKETCH_DEFAULT_STROKE, strokeWidth: 3 });
  assert.deepEqual(strokeWidthPatch({ mode: "duotone", primaryColor: "#111111" }, 2.5), { strokeWidth: 2.5 });
  assert.equal(strokeWidthPatch({ mode: "monochrome" }, "nope"), null);
  assert.equal(shownStrokeWidth({ mode: "original" }), 2);
  assert.equal(shownStrokeWidth({ mode: "monochrome", strokeWidth: 2.75 }), 2.75);
  assert.equal(activeStrokeWidthPreset(1.5), 1.5);
  assert.equal(activeStrokeWidthPreset(1.75), null);
});

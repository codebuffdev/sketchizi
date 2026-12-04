import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveIconSource, normalizeSourceName, buildIconMetadata, sourceForCatalogIcon } from "../iconSourceRegistry.js";
import { classifyArtwork, classifySvgText, detectArtworkFormat } from "../iconClassifier.js";
import { normalizeIconStyle, isDefaultIconStyle, withModeDefaults, normalizeHexColor, nativePrimitiveStyle, DEFAULT_ICON_STYLE } from "../iconStylePresets.js";
import { readIconStyle } from "../iconStylePersistence.js";
import { styleArtwork, describeArtwork } from "../iconStyleService.js";
import { FILL_STROKE, GRADIENT_BOTH } from "./helpers.js";
import { sanitizeMeta } from "./sdHelper.js";

const read = (rel) => readFileSync(new URL(`../../../../${rel}`, import.meta.url), "utf8");

test("source registry recognises every library and keeps legacy data readable", () => {
  assert.equal(normalizeSourceName("AWS Architecture"), "aws");
  assert.equal(normalizeSourceName("Eraser"), "eraser");
  assert.equal(normalizeSourceName("k8s"), "kubernetes");
  assert.equal(normalizeSourceName("???"), null);
  assert.equal(resolveIconSource({ iconMetadata: { source: "eraser" }, awsResource: {} }), "eraser", "explicit metadata wins");
  assert.equal(resolveIconSource({ awsResource: {} }), "aws");
  assert.equal(resolveIconSource({ kubernetesResource: {} }), "kubernetes");
  assert.equal(resolveIconSource({ networkingResource: {} }), "networking");
  assert.equal(resolveIconSource({ iconSource: "uml" }), "uml");
  assert.equal(resolveIconSource({ iconId: "k8s-pod" }), "kubernetes");
  assert.equal(resolveIconSource({ diagramIcon: true, iconId: "mystery" }), "other");
  assert.equal(resolveIconSource({}), null);
  assert.equal(resolveIconSource(undefined), null);
  assert.equal(sourceForCatalogIcon({ source: "aws", id: "x" }), "aws");
});

test("buildIconMetadata matches the canonical schema and is purely additive", () => {
  const meta = buildIconMetadata({ id: "aws-lambda", source: "aws" }, "svg");
  assert.deepEqual(meta, {
    iconMetadata: { schemaVersion: 1, source: "aws", iconId: "aws-lambda", format: "svg" },
    iconStyle: { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 },
  });
  assert.deepEqual(Object.keys(meta).sort(), ["iconMetadata", "iconStyle"], "no iconSource / iconId / diagramIcon keys that would replace existing ones");
  assert.notEqual(meta.iconStyle, DEFAULT_ICON_STYLE, "fresh object per icon");
});

test("legacy documents: missing style metadata means Original; nothing is migrated on read", () => {
  const legacy = { diagramIcon: true, iconId: "old", iconName: "Old", iconCategory: "x" };
  const before = JSON.stringify(legacy);
  assert.deepEqual(readIconStyle(legacy), DEFAULT_ICON_STYLE);
  assert.deepEqual(readIconStyle(undefined), DEFAULT_ICON_STYLE);
  assert.deepEqual(readIconStyle({ iconStyle: "garbage" }), DEFAULT_ICON_STYLE);
  assert.equal(JSON.stringify(legacy), before);
});

test("style normalisation and defaults", () => {
  assert.equal(normalizeHexColor("#ABC"), "#aabbcc");
  assert.equal(normalizeHexColor("#12345"), null);
  assert.deepEqual(normalizeIconStyle({ mode: "duotone", primaryColor: "#FFF", opacity: -5 }), { mode: "duotone", primaryColor: "#ffffff", secondaryColor: null, opacity: 0 });
  assert.equal(isDefaultIconStyle({ mode: "original", opacity: 100 }), true);
  assert.equal(isDefaultIconStyle({ mode: "original", opacity: 99 }), false);
  const filled = withModeDefaults({ mode: "duotone" });
  assert.ok(filled.primaryColor && filled.secondaryColor);
  assert.equal(withModeDefaults({ mode: "monochrome" }).secondaryColor, null);
});

test("classification: SVG vs PNG vs JPEG, colour mode and capabilities come from content", async () => {
  assert.equal(detectArtworkFormat({ dataURL: "data:image/svg+xml;base64,AA" }), "svg");
  assert.equal(detectArtworkFormat({ mimeType: "image/png" }), "png");
  assert.equal(detectArtworkFormat({ dataURL: "data:image/jpeg;base64,AA" }), "jpeg");
  assert.equal(detectArtworkFormat({}), "unknown");
  const multi = classifySvgText(FILL_STROKE);
  assert.equal(multi.colorMode, "multicolor");
  assert.equal(multi.hasStroke && multi.hasFill, true);
  assert.deepEqual(multi.capabilities, { original: true, monochrome: true, duotone: true, opacity: true });
  const one = classifySvgText('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z" fill="#123456"/></svg>');
  assert.equal(one.colorMode, "monochrome");
  assert.equal(classifySvgText(GRADIENT_BOTH).capabilities.duotone, false, "capability reflects what can really be done");
  const unsafe = classifySvgText('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
  assert.equal(unsafe.supported, false);
  assert.equal(unsafe.capabilities.monochrome, false);
  assert.equal(unsafe.capabilities.opacity, true);
  const jpeg = await classifyArtwork({ mimeType: "image/jpeg", dataURL: "data:image/jpeg;base64,AA" });
  assert.deepEqual(jpeg.capabilities, { original: true, monochrome: false, duotone: false, opacity: true });
  assert.equal((await classifyArtwork({ mimeType: "image/svg+xml" })).supported, false);
});

test("service API: original mode is a no-op, svg works, raster duotone refused, describe reports capabilities", async () => {
  assert.deepEqual(await styleArtwork({ format: "svg", svg: FILL_STROKE }, { mode: "original" }), { ok: true, unchanged: true });
  const r = await styleArtwork({ format: "svg", svg: FILL_STROKE }, { mode: "monochrome", primaryColor: "#059669" });
  assert.equal(r.ok, true);
  assert.equal(r.mimeType, "image/svg+xml");
  const d = await styleArtwork({ format: "raster", dataURL: "data:image/png;base64,AA", mimeType: "image/png" }, { mode: "duotone", primaryColor: "#000000", secondaryColor: "#ffffff" });
  assert.equal(d.ok, false);
  assert.equal((await describeArtwork({ format: "svg", svg: FILL_STROKE })).capabilities.duotone, true);
  assert.equal((await describeArtwork(null)).capabilities.monochrome, false);
});

test("native System Design primitives use native styling (currentColor), never the image pipeline", () => {
  assert.equal(nativePrimitiveStyle(undefined), null);
  assert.equal(nativePrimitiveStyle({ mode: "original", opacity: 100 }), null);
  assert.deepEqual(nativePrimitiveStyle({ mode: "monochrome", primaryColor: "#059669", opacity: 50 }), { color: "#059669", opacity: 0.5 });
  assert.deepEqual(nativePrimitiveStyle({ mode: "duotone", primaryColor: "#059669", secondaryColor: "#334155", opacity: 100 }), { color: "#334155", opacity: 1 });
  const icon = read("features/system-design/PrimitiveIcon.jsx");
  assert.match(icon, /nativePrimitiveStyle/);
  assert.doesNotMatch(icon, /styleArtwork|recolorSvg/);
  const meta = sanitizeMeta({ kind: "load-balancer", iconStyle: { mode: "monochrome", primaryColor: "#059669", opacity: 100 } });
  assert.equal(meta.iconStyle.primaryColor, "#059669");
  assert.equal("iconStyle" in sanitizeMeta({ kind: "load-balancer" }), false, "existing meta shape unchanged when unstyled");
  assert.equal("iconStyle" in sanitizeMeta({ kind: "load-balancer", iconStyle: { mode: "original", opacity: 100 } }), false);
});

test("insertion services only ADD metadata; existing properties are still written", () => {
  const std = read("features/icon-library/iconInsertionService.js");
  for (const key of ["diagramIcon: true", "iconId: icon.id", "iconName: icon.name", "iconCategory: icon.category"]) assert.ok(std.includes(key), key);
  assert.match(std, /\.\.\.buildIconMetadata\(icon, "svg"\)/);
  assert.match(std, /fileId = contentFileId\("icon"/, "content-derived id scheme unchanged");
  const aws = read("features/aws-resources/awsResourceService.js");
  assert.match(aws, /buildIconMetadata\(\{ id: icon\?\.id, source: "aws" \}, "svg", "aws"\)/);
  assert.match(aws, /awsResourcePart/);
  const k8s = read("features/kubernetes-resources/kubernetesResourceService.js");
  assert.match(k8s, /buildIconMetadata\(\{ id: icon\?\.id, source: "kubernetes" \}/);
  assert.ok(!/iconSource: "aws"/.test(aws), "no new iconSource keys (architecture detection reads them)");
  const net = read("features/networking/networkingIconArtwork.js");
  assert.match(net, /networkingResourcePart: "glyph"/);
});

test("existing shape-formatting protection for library images is untouched; icon styling uses a separate handler", () => {
  const canvasTools = read("features/canvas/useCanvasTools.js");
  assert.match(canvasTools, /Keep library image/);
  assert.doesNotMatch(canvasTools, /recolorSvgDataUrl|iconCanvasAdapter|useIconAppearance/);
  const toolbar = read("components/app/ContextualFormattingToolbar.jsx");
  assert.doesNotMatch(toolbar, /recolorableIconSelection|recolorSvgDataUrl/);
  assert.match(toolbar, /element\.type === "image" && \(element\.customData\?\.iconId \|\| element\.customData\?\.diagramIcon\)/);
  assert.match(toolbar, /useIconAppearance\(/);
  assert.match(toolbar, /iconAppearance\.hasTargets/);
  assert.match(toolbar, /IconAppearancePanel/);
});

test("the canvas mounts the contextual formatting toolbar so icon appearance is reachable", () => {
  const canvas = read("components/app/SketchiziCanvas.jsx");
  assert.match(canvas, /import ContextualFormattingToolbar from "\.\/ContextualFormattingToolbar"/);
  assert.match(canvas, /<ContextualFormattingToolbar apiRef=\{apiRef\} canvasRootRef=\{canvasRootRef\} canvasRevision=\{canvasRevision\} selectedElements=\{selectedElements\} canEdit=\{canEdit && !viewModeEnabled\}/);
});

test("the engine contains no regex-based SVG recolouring (structured parsing only)", () => {
  for (const file of ["svgRecolorEngine.js", "svgDuotoneEngine.js"]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /\.replace\(|\.match\(|new RegExp|RegExp\(/, file);
  }
});

test("the legacy iconColorService is now a thin wrapper over the structured engine", async () => {
  const legacy = await import("../../iconColorService.js");
  const src = read("features/icon-library/iconColorService.js");
  assert.doesNotMatch(src, /\.replace\(|new RegExp|\/<\(path/, "no regex recolouring remains");
  assert.match(src, /styling\/svgRecolorEngine\.js/);
  const out = legacy.recolorSvgMarkup(FILL_STROKE, "#ff0000");
  assert.ok(out.includes("#ff0000"));
  assert.equal(legacy.recolorSvgMarkup('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>', "#ff0000"), null);
  assert.equal(legacy.recolorSvgMarkup(FILL_STROKE, "red"), null);
  assert.equal(legacy.recolorSvgDataUrl("data:text/plain,x", "#ff0000"), null);
  assert.match(legacy.recolorSvgDataUrl(`data:image/svg+xml;base64,${Buffer.from(FILL_STROKE).toString("base64")}`, "#ff0000"), /^data:image\/svg\+xml;base64,/);
});

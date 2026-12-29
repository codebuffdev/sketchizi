// Regression tests for "Icon Appearance controls are not visible".
//
// Root cause: the Icon Appearance UI had been wired into ContextualFormattingToolbar.jsx, a component
// that nothing mounts. The live contextual UI is ToolOptionsDock, whose `supported` list excludes
// "image", so a lone selected icon hid the whole dock. The earlier tests only grepped the orphaned
// file's source, so they stayed green. These tests cover the mounted architecture and the real flow:
//   canvas selection -> target detection -> classification -> eligibility -> dock visibility -> panel -> engine.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveIconDockState } from "../iconDockState.js";
import { classifyElementTarget, classifySvgText, getIconTargetKind } from "../iconClassifier.js";
import { applyIconStyleToSelection, resolveIconTargets } from "../iconCanvasAdapter.js";
import { dataUrlToText, readIconStyle, readOriginalArtwork } from "../iconStylePersistence.js";
import { parseSvg, walkElements } from "../svgParser.js";
import { CAPTURE, createFakeApi, imageEl, shapeEl, svgFile } from "./fakeApi.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

// A "purple background + dark funnel" library icon, like the one in the bug report.
const PURPLE_FUNNEL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" fill="#b57cff"/><path d="M10 14h28L27 26v10l-6 4V26z" fill="none" stroke="#111827" stroke-width="2"/><rect x="18" y="6" width="4" height="4" fill="none" stroke="#111827" stroke-width="2"/></svg>';
const libraryMeta = { diagramIcon: true, iconId: "essentials-funnel", iconName: "Funnel", iconCategory: "Essentials", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "essentials-funnel", format: "svg" } };
const paints = (api, id) => {
  const parsed = parseSvg(dataUrlToText(api.getFiles()[api.byId(id).fileId].dataURL));
  return [...walkElements(parsed.root)].filter((e) => e.name !== "svg" && e.attrs).map((e) => `${e.attrs.fill ?? "-"}|${e.attrs.stroke ?? "-"}`);
};
const run = (api, ids, style) => applyIconStyleToSelection({ api, selectedElements: ids.map((id) => api.byId(id)), style, ...CAPTURE, now: 5000, random: () => 0.5 });
const scene = () => createFakeApi({
  elements: [imageEl("icon", "f-orig", libraryMeta, { width: 120, height: 120 }), shapeEl("box")],
  files: { "f-orig": svgFile("f-orig", PURPLE_FUNNEL) },
});

// ---- 1. Architecture: the feature must be reachable from the app entry --------------------------------

function importGraph(entryRel) {
  const seen = new Set();
  const queue = [resolve(SRC, entryRel)];
  const spec = /(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g;
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    if (!/\.(jsx?|mjs)$/.test(file)) continue;
    for (const [, rel] of readFileSync(file, "utf8").matchAll(spec)) {
      const base = resolve(dirname(file), rel);
      const candidates = [base, `${base}.js`, `${base}.jsx`, `${base}.mjs`, join(base, "index.js"), join(base, "index.jsx")];
      const hit = candidates.find((c) => existsSync(c) && !/\/$/.test(c) && /\.[a-z]+$/.test(c));
      if (hit) queue.push(hit);
    }
  }
  return seen;
}

test("the icon options are reachable from the app entry (not orphaned)", () => {
  const reachable = [...importGraph("main.jsx")].map((file) => file.slice(SRC.length + 1));
  for (const required of [
    "components/app/ToolOptionsDock.jsx",
    "features/icon-library/styling/useIconAppearance.js",
    "features/icon-library/styling/iconCanvasAdapter.js",
  ]) assert.ok(reachable.includes(required), `${required} must be reachable from src/main.jsx`);
});

test("exactly one contextual options surface is mounted: ToolOptionsDock, and no second toolbar", () => {
  const canvas = read("components/app/SketchiziCanvas.jsx");
  assert.equal((canvas.match(/<ToolOptionsDock\b/g) || []).length, 1);
  assert.doesNotMatch(canvas, /ContextualFormattingToolbar/, "the legacy toolbar must not be mounted next to the dock");
  const dock = read("components/app/ToolOptionsDock.jsx");
  assert.doesNotMatch(dock, /ContextualFormattingToolbar/);
});

// ---- 2. The mounted dock actually exposes Icon Appearance --------------------------------------------

test("the options bar handles icons itself: no floating window, no pencil", () => {
  const dock = read("components/app/ToolOptionsDock.jsx");
  const hookAt = dock.indexOf("useIconAppearance({ apiRef, selectedElements: selected");
  const earlyReturnAt = dock.indexOf("if (!isVisible && !dockPresence.mounted) return null;");
  assert.ok(hookAt > 0 && earlyReturnAt > hookAt, "hook must run on every render, before the early return");
  assert.equal((dock.match(/useIconAppearance\(/g) || []).length, 1);
  assert.doesNotMatch(dock, /IconAppearancePanel|IconEditTrigger|appearanceSession|createPortal/);
  assert.doesNotMatch(read("components/app/SketchiziCanvas.jsx"), /<ContextualFormattingToolbar\b/);
});

// ---- 3. Dock visibility: the exact condition that hid the controls -----------------------------------

test("icons alone show the bar with icon options, one or many", () => {
  const icon = imageEl("icon", "f", libraryMeta);
  for (const selected of [[icon], [icon, imageEl("icon2", "f", libraryMeta)]]) {
    const state = deriveIconDockState({ selected, isSelection: true, supported: false /* "image" is not a drawing tool */, canEdit: true, hasTargets: true });
    assert.deepEqual(state, { iconSelection: true, iconOnlySelection: true, isVisible: true });
  }
});

test("non-icon images, view-only mode and empty selections keep their previous behaviour", () => {
  const plain = imageEl("p", "f", {});
  assert.equal(deriveIconDockState({ selected: [plain], isSelection: true, supported: false, canEdit: true, hasTargets: false }).isVisible, false);
  const icon = imageEl("icon", "f", libraryMeta);
  assert.equal(deriveIconDockState({ selected: [icon], isSelection: true, supported: false, canEdit: false, hasTargets: true }).isVisible, false);
  assert.equal(deriveIconDockState({ selected: [], isSelection: false, supported: false, canEdit: true, hasTargets: false }).isVisible, false);
  assert.equal(deriveIconDockState({ selected: [shapeEl("r")], isSelection: true, supported: true, canEdit: true, hasTargets: false }).iconSelection, false);
});

test("mixed icon + shape selection shows the full dock plus Icon Appearance, not the icon-only layout", () => {
  const state = deriveIconDockState({ selected: [imageEl("icon", "f", libraryMeta), shapeEl("box")], isSelection: true, supported: false, canEdit: true, hasTargets: true });
  assert.equal(state.isVisible, true);
  assert.equal(state.iconSelection, true);
  assert.equal(state.iconOnlySelection, false);
});

// ---- 4. Real flow for the screenshot's icon: selection -> eligibility -> panel actions -> engine ------

test("the purple-background library icon is recognised as a styleable image and is fully recolourable", () => {
  const icon = imageEl("icon", "f", libraryMeta, { width: 120, height: 120 });
  assert.equal(getIconTargetKind(icon), "image");
  assert.equal(classifyElementTarget(icon).source, "eraser");
  assert.equal(resolveIconTargets([icon], [icon]).length, 1);
  const classified = classifySvgText(PURPLE_FUNNEL);
  assert.equal(classified.supported, true);
  assert.deepEqual(classified.capabilities, { original: true, monochrome: true, duotone: true, opacity: true });
  // Ordinary shapes and untagged images are never icon targets, so the control stays hidden for them.
  assert.equal(resolveIconTargets([shapeEl("box")], []).length, 0);
  assert.equal(resolveIconTargets([imageEl("p", "f", {})], []).length, 0);
});

test("monochrome, duotone, opacity 0-100 and Reset work end to end, and Reset restores the exact original", async () => {
  const api = scene();
  const originalFile = api.byId("icon").fileId;

  let out = await run(api, ["icon"], { mode: "monochrome", primaryColor: "#059669", opacity: 100 });
  assert.equal(out.results[0].ok, true);
  assert.notEqual(api.byId("icon").fileId, originalFile);
  assert.ok(paints(api, "icon").some((p) => p.includes("#059669")));
  assert.equal(readIconStyle(api.byId("icon").customData).mode, "monochrome");

  out = await run(api, ["icon"], { mode: "duotone", primaryColor: "#059669", secondaryColor: "#334155", opacity: 100 });
  assert.equal(out.results[0].ok, true);
  const duo = paints(api, "icon").join(" ");
  assert.ok(duo.includes("#059669") && duo.includes("#334155"), duo);

  for (const opacity of [0, 37, 100]) {
    out = await run(api, ["icon"], { mode: "duotone", primaryColor: "#059669", secondaryColor: "#334155", opacity });
    assert.equal(api.byId("icon").opacity, opacity);
  }

  out = await run(api, ["icon"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(api.byId("icon").fileId, originalFile, "reset returns to the exact original file");
  assert.equal(api.byId("icon").opacity, 100);
  assert.equal(readIconStyle(api.byId("icon").customData).mode, "original");
  assert.equal(readOriginalArtwork(api.byId("icon").customData), null, "no stale styled-state remains after reset");
  assert.equal(dataUrlToText(api.getFiles()[originalFile].dataURL), PURPLE_FUNNEL, "original artwork bytes are untouched");
});

test("styling participates in undo / redo", async () => {
  const api = scene();
  const originalFile = api.byId("icon").fileId;
  await run(api, ["icon"], { mode: "monochrome", primaryColor: "#059669", opacity: 100 });
  const styledFile = api.byId("icon").fileId;
  assert.notEqual(styledFile, originalFile);
  api.undo();
  assert.equal(api.byId("icon").fileId, originalFile);
  api.redo();
  assert.equal(api.byId("icon").fileId, styledFile);
});

test("multi-selection styles only icons; a shape selected alongside is left untouched", async () => {
  const api = scene();
  const before = api.byId("box");
  const out = await applyIconStyleToSelection({ api, selectedElements: [api.byId("icon"), api.byId("box")], style: { mode: "monochrome", primaryColor: "#059669", opacity: 80 }, ...CAPTURE, now: 5000, random: () => 0.5 });
  assert.equal(out.targets, 1);
  assert.equal(api.byId("box"), before);
  assert.equal(api.byId("icon").opacity, 80);
});

test("unsupported artwork fails safely: original kept, a reason is reported, opacity still works", async () => {
  const unsafe = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>';
  const api = createFakeApi({ elements: [imageEl("icon", "f-bad", libraryMeta)], files: { "f-bad": svgFile("f-bad", unsafe) } });
  const out = await run(api, ["icon"], { mode: "monochrome", primaryColor: "#059669", opacity: 100 });
  assert.equal(out.results[0].ok, false);
  assert.ok(out.results[0].reason);
  assert.equal(api.byId("icon").fileId, "f-bad", "artwork unchanged");
  await run(api, ["icon"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 40 });
  assert.equal(api.byId("icon").opacity, 40);
  assert.equal(api.byId("icon").fileId, "f-bad");
});

test("dock flow: Icon Appearance appears for Essential icons only; other categories keep the pre-existing dock behaviour", () => {
  const dockFor = (selected) => {
    const targets = resolveIconTargets(selected, selected);
    return deriveIconDockState({ selected, isSelection: selected.length > 0, supported: selected.some((e) => e.type !== "image"), canEdit: true, hasTargets: targets.length > 0 });
  };
  const aws = imageEl("aws", "f", { diagramIcon: true, iconId: "aws-lambda", awsResource: { awsResourceId: "r" }, awsResourcePart: "icon" });
  const k8s = imageEl("k8s", "f", { diagramIcon: true, iconId: "k8s-pod", kubernetesResource: { kubernetesResourceId: "k" }, kubernetesResourcePart: "icon" });
  const net = imageEl("net", "f", { diagramIcon: true, networkingResource: { networkingResourceId: "n" }, networkingResourcePart: "icon" });
  const imported = imageEl("imp", "f", { iconMetadata: { schemaVersion: 1, source: "custom", iconId: null, format: "svg" } });
  assert.deepEqual(dockFor([imageEl("e", "f", libraryMeta)]), { iconSelection: true, iconOnlySelection: true, isVisible: true });
  for (const excluded of [aws, k8s, net, imported]) {
    assert.deepEqual(dockFor([excluded]), { iconSelection: false, iconOnlySelection: false, isVisible: false }, `${excluded.id}: no Icon Appearance`);
  }
  // Two of them can be aligned, but have no color: not the bar of a shape.
  assert.deepEqual(dockFor([aws, k8s]), { iconSelection: false, iconOnlySelection: true, isVisible: true });
  // Mixed: the dock and its Icon Appearance group are offered because an Essential icon is selected...
  const mixed = dockFor([imageEl("e", "f", libraryMeta), aws, shapeEl("box")]);
  assert.equal(mixed.iconSelection, true);
  assert.equal(mixed.iconOnlySelection, false, "ordinary formatting controls stay available");
  // ...and a selection with no Essential member never gets it.
  assert.equal(dockFor([aws, k8s, shapeEl("box")]).iconSelection, false);
});


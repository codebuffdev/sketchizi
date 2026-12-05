// Icon Appearance inspector: adaptive layout, hex validation, swap, opacity sync, positioning,
// live preview through the real engine, and compatibility with the single mounted ToolOptionsDock.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  OPACITY_PRESETS, activeOpacityPreset, mixedSelectionBanner, quickTintPatch, colorPatch, inspectorLayout, modePatch, parseHexInput, swapPatch,
} from "../iconInspectorModel.js";
import { iconScreenRect, overlapArea, placeInspector, sceneToViewport } from "../iconInspectorPosition.js";
import { applyIconStyleToSelection, getSharedIconStyle, resolveIconTargets } from "../iconCanvasAdapter.js";
import { getIconTargetKind } from "../iconClassifier.js";
import { dataUrlToText, readIconStyle } from "../iconStylePersistence.js";
import { normalizeIconStyle } from "../iconStylePresets.js";
import { parseSvg, walkElements } from "../svgParser.js";
import { CAPTURE, createFakeApi, imageEl, shapeEl, svgFile } from "./fakeApi.js";
import { FILL_STROKE } from "./helpers.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");
const essential = { diagramIcon: true, iconId: "essentials-funnel", iconCategory: "Essentials", iconMetadata: { schemaVersion: 1, source: "eraser", iconId: "essentials-funnel", format: "svg" } };
const meta = (source) => ({ diagramIcon: true, iconId: `${source}-x`, iconMetadata: { schemaVersion: 1, source, iconId: `${source}-x`, format: "svg" } });
const paints = (api, id) => [...walkElements(parseSvg(dataUrlToText(api.getFiles()[api.byId(id).fileId].dataURL)).root)]
  .filter((e) => e.name !== "svg" && e.attrs).map((e) => `${e.attrs.fill ?? "-"}|${e.attrs.stroke ?? "-"}`);
const scene = (extra = []) => createFakeApi({ elements: [imageEl("icon", "f-orig", essential), ...extra], files: { "f-orig": svgFile("f-orig", FILL_STROKE) } });
const run = (api, ids, style) => applyIconStyleToSelection({ api, selectedElements: ids.map((id) => api.byId(id)), style, ...CAPTURE, now: 9000, random: () => 0.5 });
const apply = (api, patch) => run(api, ["icon"], normalizeIconStyle({ ...getSharedIconStyle(resolveIconTargets([api.byId("icon")])), ...patch }));

// ---- eligibility (category metadata only) ------------------------------------------------------------

test("eligibility: only Essential-category metadata exposes the inspector; every other source and missing metadata fail closed", () => {
  const target = (customData, extra) => getIconTargetKind(imageEl("e", "f", customData, extra));
  assert.equal(target(essential), "image");
  for (const source of ["aws", "kubernetes", "networking", "uml", "mindmap", "system-design", "custom"]) {
    assert.equal(target(meta(source)), null, `${source} must not be styleable`);
  }
  for (const format of ["svg", "png", "jpeg"]) {
    assert.equal(target({ diagramIcon: true, iconId: "upload-1", iconMetadata: { schemaVersion: 1, source: "custom", iconId: "upload-1", format } }), null, `imported ${format}`);
  }
  // missing / ambiguous metadata: nothing may be inferred from id prefixes, file names or artwork
  assert.equal(target({ diagramIcon: true, iconId: "essentials-funnel" }), null);
  assert.equal(target({ diagramIcon: true, iconId: "essentials-funnel", fileName: "essentials-funnel.svg" }), null);
  assert.equal(target({}), null);
  assert.equal(target(undefined), null);
  assert.equal(target({ diagramIcon: true, iconMetadata: { source: "" } }), null);
});

// ---- adaptive layout --------------------------------------------------------------------------------

test("adaptive layout renders exactly the controls each mode needs and reserves no space for hidden ones", () => {
  assert.deepEqual(inspectorLayout("original", 100), { primary: false, secondary: false, swap: false, opacity: false, originalState: true, quickTint: true });
  assert.deepEqual(inspectorLayout("monochrome"), { primary: true, secondary: false, swap: false, opacity: true, originalState: false, quickTint: false });
  assert.deepEqual(inspectorLayout("duotone"), { primary: true, secondary: true, swap: true, opacity: true, originalState: false, quickTint: false });
  // an Original icon that carries reduced opacity still exposes it, so no state is ever hidden from the user
  assert.equal(inspectorLayout("original", 60).opacity, true);
  assert.equal(inspectorLayout("garbage").originalState, true);
});

// ---- hex input --------------------------------------------------------------------------------------

test("hex validation accepts #rgb / #rrggbb (with or without #) and rejects everything else", () => {
  assert.deepEqual(parseHexInput("#10B981"), { ok: true, hex: "#10b981" });
  assert.deepEqual(parseHexInput("abc"), { ok: true, hex: "#aabbcc" });
  assert.deepEqual(parseHexInput("  #0f0  "), { ok: true, hex: "#00ff00" });
  for (const bad of ["", "#", "#12", "#12345", "#1234567", "#gggggg", "red", "rgb(1,2,3)", "#12345678", null, undefined]) {
    assert.deepEqual(parseHexInput(bad), { ok: false, hex: null }, `${JSON.stringify(bad)} must be rejected`);
  }
});

// ---- patches ----------------------------------------------------------------------------------------

test("mode, colour and swap patches", () => {
  const original = normalizeIconStyle({});
  assert.deepEqual(modePatch(original, "original"), { mode: "original", primaryColor: null, secondaryColor: null });
  assert.equal(modePatch(original, "monochrome").primaryColor, "#059669");
  const duo = modePatch(original, "duotone");
  assert.deepEqual([duo.primaryColor, duo.secondaryColor], ["#059669", "#334155"]);
  assert.equal(colorPatch(original, "primary", "#111111").mode, "monochrome");
  assert.equal(colorPatch(normalizeIconStyle({ mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" }), "primary", "#333333").mode, "duotone");
  assert.deepEqual(colorPatch(original, "secondary", "#222222"), { mode: "duotone", primaryColor: "#059669", secondaryColor: "#222222" });
  assert.deepEqual(swapPatch(normalizeIconStyle({ mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" })), { mode: "duotone", primaryColor: "#222222", secondaryColor: "#111111" });
  // swapping twice is the identity
  const s = normalizeIconStyle({ mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" });
  assert.deepEqual(swapPatch({ ...s, ...swapPatch(s) }), { mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" });
});

test("opacity: slider values and the 25/50/75/100 presets stay synchronised", () => {
  assert.deepEqual([...OPACITY_PRESETS], [25, 50, 75, 100]);
  for (const value of OPACITY_PRESETS) assert.equal(activeOpacityPreset(value), value);
  for (const value of [0, 1, 26, 74, 99]) assert.equal(activeOpacityPreset(value), null);
  assert.equal(activeOpacityPreset(100.4), 100);
  assert.equal(activeOpacityPreset(-5), null);
});

// ---- live preview through the real engine -----------------------------------------------------------

test("live preview: every inspector action restyles the canvas element immediately (monochrome, duotone, swap, opacity, original, reset)", async () => {
  const api = scene();
  await apply(api, modePatch(getSharedIconStyle(resolveIconTargets([api.byId("icon")])), "monochrome"));
  assert.equal(readIconStyle(api.byId("icon").customData).mode, "monochrome");
  assert.ok(paints(api, "icon").every((p) => !p.includes("#ff0000")), "source colours are gone");

  await apply(api, { mode: "duotone", primaryColor: "#111111", secondaryColor: "#222222" });
  const duo = paints(api, "icon").join();
  assert.ok(duo.includes("#111111") && duo.includes("#222222"), duo);

  await apply(api, swapPatch(getSharedIconStyle([{ kind: "image", element: api.byId("icon") }])));
  const swapped = readIconStyle(api.byId("icon").customData);
  assert.deepEqual([swapped.primaryColor, swapped.secondaryColor], ["#222222", "#111111"]);
  assert.deepEqual(paints(api, "icon"), ["#222222|-", "none|#111111"], "canvas reflects the swap: fill is now the old secondary, stroke the old primary");

  await apply(api, { opacity: 50 });
  assert.equal(api.byId("icon").opacity, 50);
  assert.equal(getSharedIconStyle(resolveIconTargets([api.byId("icon")])).opacity, 50, "inspector reads the same value back");

  await apply(api, { mode: "original" });
  assert.equal(api.byId("icon").fileId, "f-orig", "Original restores the exact original artwork");

  await apply(api, { mode: "monochrome", primaryColor: "#10b981", opacity: 40 });
  await run(api, ["icon"], { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
  assert.equal(api.byId("icon").fileId, "f-orig");
  assert.equal(api.byId("icon").opacity, 100);
  assert.equal(api.byId("icon").customData.iconOriginal, undefined, "Reset drops the embedded copy");
});

test("closing and reopening the inspector loses nothing: style is read back from the element, and undo/redo walks the edits", async () => {
  const api = scene();
  await apply(api, { mode: "duotone", primaryColor: "#123456", secondaryColor: "#abcdef", opacity: 75 });
  const afterEdit = api.byId("icon");
  const reopened = getSharedIconStyle(resolveIconTargets([afterEdit]));
  assert.deepEqual(reopened, { mode: "duotone", primaryColor: "#123456", secondaryColor: "#abcdef", opacity: 75 });
  api.undo();
  assert.equal(api.byId("icon").fileId, "f-orig");
  api.redo();
  assert.equal(api.byId("icon").customData.iconStyle.primaryColor, "#123456");
});

test("per-icon isolation and mixed selections: only Essential icons change, excluded elements stay byte-for-byte identical", async () => {
  const awsEl = imageEl("aws", "f-aws", meta("aws"));
  const imported = imageEl("imp", "f-imp", { diagramIcon: true, iconId: "u", iconMetadata: { schemaVersion: 1, source: "custom", iconId: "u", format: "svg" } });
  const otherEssential = imageEl("icon2", "f-orig", essential);
  const api = createFakeApi({
    elements: [imageEl("icon", "f-orig", essential), otherEssential, awsEl, imported, shapeEl("box")],
    files: { "f-orig": svgFile("f-orig", FILL_STROKE), "f-aws": svgFile("f-aws", FILL_STROKE), "f-imp": svgFile("f-imp", FILL_STROKE) },
  });
  const before = JSON.stringify(["aws", "imp", "box"].map((id) => api.byId(id)));
  await run(api, ["icon", "aws", "imp", "box"], { mode: "monochrome", primaryColor: "#ff00ff", secondaryColor: null, opacity: 30 });
  assert.equal(JSON.stringify(["aws", "imp", "box"].map((id) => api.byId(id))), before);
  assert.equal(api.byId("icon").opacity, 30);
  assert.equal(api.byId("icon2").opacity, 100, "an unselected Essential icon is isolated");
  assert.equal(api.byId("icon2").fileId, "f-orig");
});

// ---- positioning ------------------------------------------------------------------------------------

const VIEW = { width: 1280, height: 800 };
const PANEL = { width: 268, height: 330 };
const inside = (p, size = PANEL, view = VIEW, margin = 8) => p.left >= margin && p.top >= margin && p.left + size.width <= view.width - margin && p.top + size.height <= view.height - margin;

test("positioning: sits beside the icon without overlapping it", () => {
  const anchor = { left: 400, top: 300, width: 96, height: 96 };
  const p = placeInspector({ anchor, size: PANEL, viewport: VIEW });
  assert.equal(p.placement, "right");
  assert.equal(p.overlaps, false);
  assert.equal(overlapArea({ left: p.left, top: p.top, width: PANEL.width, height: PANEL.height }, anchor), 0);
  assert.ok(inside(p));
});

test("positioning: flips left, below or above when the preferred side would leave the viewport", () => {
  const rightEdge = placeInspector({ anchor: { left: 1180, top: 300, width: 60, height: 60 }, size: PANEL, viewport: VIEW });
  assert.equal(rightEdge.placement, "left");
  assert.ok(inside(rightEdge));
  // a wide icon that fills the width leaves only above / below
  const wide = placeInspector({ anchor: { left: 20, top: 120, width: 1240, height: 120 }, size: PANEL, viewport: VIEW });
  assert.ok(["below", "above"].includes(wide.placement), wide.placement);
  assert.equal(wide.overlaps, false);
  assert.ok(inside(wide));
  const bottom = placeInspector({ anchor: { left: 20, top: 700, width: 1240, height: 80 }, size: PANEL, viewport: VIEW });
  assert.equal(bottom.placement, "above");
});

test("positioning: always clamped on-screen, even for icons that are off-screen or on tiny viewports", () => {
  for (const anchor of [{ left: -500, top: -500, width: 50, height: 50 }, { left: 5000, top: 5000, width: 50, height: 50 }, { left: 640, top: 400, width: 4000, height: 4000 }]) {
    assert.ok(inside(placeInspector({ anchor, size: PANEL, viewport: VIEW })), JSON.stringify(anchor));
  }
  const phone = { width: 360, height: 520 };
  const p = placeInspector({ anchor: { left: 150, top: 200, width: 60, height: 60 }, size: { width: 268, height: 900 }, viewport: phone });
  assert.ok(p.maxHeight <= phone.height - 16, "panel is capped so it scrolls instead of clipping");
  assert.ok(p.top >= 8 && p.left >= 8 && p.left + 268 <= phone.width - 8);
  assert.equal(placeInspector({ anchor: null, size: PANEL, viewport: VIEW }).placement, "center");
});

test("positioning: avoids the Tool Options dock when another side is free", () => {
  const anchor = { left: 400, top: 650, width: 80, height: 80 };
  const dock = { left: 300, top: 740, width: 700, height: 52 };
  const p = placeInspector({ anchor, size: PANEL, viewport: VIEW, avoid: [dock] });
  assert.equal(overlapArea({ left: p.left, top: p.top, width: PANEL.width, height: PANEL.height }, dock), 0);
});

test("anchor rect follows pan, zoom, canvas offset and rotation", () => {
  const el = { x: 100, y: 50, width: 40, height: 20, angle: 0 };
  assert.deepEqual(sceneToViewport(100, 50, { scrollX: 10, scrollY: -5, zoom: { value: 2 }, offsetLeft: 3, offsetTop: 4 }), [223, 94]);
  assert.deepEqual(iconScreenRect([el], { scrollX: 10, scrollY: -5, zoom: { value: 2 }, offsetLeft: 3, offsetTop: 4 }), { left: 223, top: 94, width: 80, height: 40 });
  const rotated = iconScreenRect([{ ...el, angle: Math.PI / 2 }], { zoom: { value: 1 } });
  assert.ok(Math.abs(rotated.width - 20) < 1e-9 && Math.abs(rotated.height - 40) < 1e-9);
  const union = iconScreenRect([el, { x: 300, y: 300, width: 10, height: 10, angle: 0 }], {});
  assert.deepEqual(union, { left: 100, top: 50, width: 210, height: 260 });
  assert.equal(iconScreenRect([], {}), null);
});

// ---- UI structure / accessibility / toolbar compatibility -------------------------------------------

test("panel exposes the specified structure and accessible, tooltipped controls", () => {
  const panel = read("components/app/IconAppearancePanel.jsx");
  for (const text of ["Icon Appearance", "Style your selected icon", "Original", "Mono", "Duotone", "Primary Color", "Secondary Color", "Swap", "This icon supports color customization", "Essential"]) {
    assert.ok(panel.includes(text), `missing: ${text}`);
  }
  for (const label of ["Reset to original", "Done", "Copy ${label} hex", "${label} hex value", "${label} custom color picker", "Icon opacity", "Opacity presets"]) {
    assert.ok(panel.includes(`aria-label="${label}"`) || panel.includes(`aria-label={\`${label}\`}`), `aria-label missing: ${label}`);
  }
  assert.match(panel, /title="Reset to original"/);
  assert.match(panel, /title="Done \(Esc\)"/);
  assert.match(panel, /<span>Done<\/span>/);
  assert.doesNotMatch(panel, /lock icon appearance|<rect x="5" y="11"/, "no lock icon while editing; Done uses a check");
  assert.match(panel, /aria-label="Done"[^>]*>\s*<Glyph size=\{12\}><path d="m5 12\.5 4\.5 4\.5L19 7\.5" \/>/);
  assert.doesNotMatch(panel, /Close Icon Appearance/, "the x close button is replaced by Done");
  assert.match(panel, /title=\{copied \? "Copied" : "Copy color"\}/);
  assert.match(panel, /aria-invalid=\{invalid\}/);
  assert.match(panel, /role="tablist"/);
  assert.match(panel, /aria-selected=\{style\.mode === mode\}/);
  assert.doesNotMatch(panel, /disabled color|purple|#7c3aed|gradient/i);
  // hidden controls are not rendered at all
  assert.match(panel, /layout\.secondary && \(/);
  assert.match(panel, /layout\.opacity && <OpacityControl/);
  assert.match(panel, /layout\.quickTint && /);
  assert.match(panel, /Quick tint \(1-click apply\)/);
});

test("styles: visible focus, emerald accent, no purple chrome, reduced motion respected", () => {
  const css = read("styles/icon-appearance.css");
  const inspector = css.slice(css.indexOf(".sk-icon-appearance-popover {"));
  assert.match(inspector, /:focus-visible \{ outline: 2px solid var\(--ia-accent\)/);
  assert.match(inspector, /--ia-accent: #10b981/);
  assert.doesNotMatch(inspector.replace(/\/\*[\s\S]*?\*\//g, ""), /(?:#7c3aed|purple|violet)/i);
  assert.match(inspector, /prefers-reduced-motion: reduce/);
  assert.match(inspector, /max-width|maxWidth|overflow: auto/);
});

test("existing toolbar compatibility: one dock, no second toolbar, inspector reached only through ToolOptionsDock", () => {
  const dock = read("components/app/ToolOptionsDock.jsx");
  for (const rel of ["App.jsx", "components/app/SketchiziCanvas.jsx"]) assert.doesNotMatch(read(rel), /<ContextualFormattingToolbar\b/, `${rel} must not mount a second toolbar`);
  assert.equal((dock.match(/<IconAppearancePanel\b/g) || []).length, 1);
  assert.match(dock, /useIconInspectorPlacement\(\{ open: iconPanelOpen, anchor: iconInspectorAnchor, panelRef: iconPanelRef \}\)/);
  // placement hook runs before the early return so hook order never changes
  assert.ok(dock.indexOf("useIconInspectorPlacement({") < dock.indexOf("if (!isVisible && !dockPresence.mounted) return iconInlineUi;"));
  // existing formatting controls are still there
  for (const kept of ["Shape modifiers & layers", 'label="Opacity"', "Text color", "Align"]) assert.ok(dock.includes(kept), `dock lost: ${kept}`);
  // the inspector is placed from the live selection, and the engine is reused rather than reimplemented
  assert.match(dock, /iconScreenRect\(\[iconSingle\], appState\)/);
  const panel = read("components/app/IconAppearancePanel.jsx");
  assert.doesNotMatch(panel, /iconStyleService|svgRecolorEngine|fetch\(|XMLHttpRequest/);
});

test("quick tint: one click from Original yields Monochrome + color; invalid hex yields nothing", () => {
  assert.deepEqual(quickTintPatch("#10B981"), { mode: "monochrome", primaryColor: "#10b981" });
  assert.equal(quickTintPatch("green"), null);
});

test("mixed-selection banner appears only when non-Essential items are also selected", () => {
  assert.equal(mixedSelectionBanner(1, 0), null);
  assert.equal(mixedSelectionBanner(0, 3), null);
  assert.equal(mixedSelectionBanner(1, 2), "Styling 1 Essential icon (non-Essential items preserved)");
  assert.equal(mixedSelectionBanner(3, 1), "Styling 3 Essential icons (non-Essential items preserved)");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isOwnedByBelowToolbar } from "../src/features/canvas/spatialText/spatialTextModel.js";
import { buildPresetSkeleton } from "../src/features/canvas/presetShapes.js";
import { DOCK_SLOTS, resolveActiveChild } from "../src/components/app/primaryDockModel.js";

const read = (rel) => readFileSync(new URL(`../src/${rel}`, import.meta.url), "utf8");

test("text dock slot keeps the spec order: Freeform, Markdown, Sticky, Code", () => {
  const slot = DOCK_SLOTS.find((s) => s.id === "text");
  assert.deepEqual(slot.tools.map((c) => c.id), ["text", "markdown-box", "sticky-note", "code-block"]);
});

test("armed Sticky tool resolves to the sticky dock child; legacy preset skeleton is still available", () => {
  assert.equal(resolveActiveChild({ customTool: "stickynote" })?.id, "sticky-note");
  assert.ok(buildPresetSkeleton("sticky-note"));
});

test("dock arms the spatial sticky (not the legacy shape preset) and treats it as a placement tool", () => {
  const dock = read("components/app/PrimaryDock.jsx");
  assert.match(dock, /CUSTOM_TOOLS = \[[^\]]*"stickynote"/);
  assert.match(dock, /PLACEMENT_CUSTOM_TOOLS = new Set\(\[[^\]]*"stickynote"/);
  assert.match(dock, /stickyArm[\s\S]{0,400}sketchizi:activate-tool[\s\S]{0,80}stickynote/);
  assert.match(read("components/app/useDockView.js"), /"stickynote"/);
});

test("Markdown layer creates sticky variant at default amber and a sticky-sized width", () => {
  const layer = read("components/app/MarkdownBoxLayer.jsx");
  assert.match(layer, /STICKY_NOTE_TOOL_ID/);
  assert.match(layer, /variant: "sticky", stickyColor: "amber"/);
  assert.match(layer, /STICKY_METRICS\.defaultWidth/);
});

test("floating toolbar: portal, data-floating-toolbar marker, focus-keeping mousedown, popovers marked too", () => {
  const src = read("components/app/BelowTextFloatingToolbar.jsx");
  assert.match(src, /FLOATING_TOOLBAR_ATTR/);
  assert.equal((src.match(/\[FLOATING_TOOLBAR_ATTR\]: "true"/g) || []).length, 2, "toolbar root and dropdown popover are both marked");
  assert.match(src, /shouldKeepEditorFocus\(event\.target\)\) event\.preventDefault\(\)/);
  assert.match(src, /createPortal/);
  assert.match(src, /computeBelowToolbarPlacement/);
  assert.match(src, /sceneRectToClientRect/);
  assert.doesNotMatch(src, /localStorage/);
});

test("toolbar is mounted exactly once on the canvas and reuses the existing style engine for Freeform Text", () => {
  const canvas = read("components/app/SketchiziCanvas.jsx");
  assert.equal((canvas.match(/<BelowTextFloatingToolbar\b/g) || []).length, 1);
  assert.match(canvas, /useFreeformWidthReset\(/);
  const tb = read("components/app/BelowTextFloatingToolbar.jsx");
  assert.match(tb, /applyStylePatch/);
  assert.match(tb, /commitStyleScene/);
});

test("both DOM editors ignore toolbar pointer/focus moves instead of committing", () => {
  for (const rel of ["components/app/CodeBlockEditor.jsx", "components/app/MarkdownBoxEditor.jsx"]) {
    const src = read(rel);
    assert.match(src, /isInsideFloatingToolbar\(event\.target\)/, rel);
    assert.match(src, /isToolbarFocusMove\(event\)/, rel);
    assert.match(src, /setSpatialSession\(published\)/, rel);
    assert.match(src, /clearSpatialSession\(publishedRef\.current\)/, rel);
  }
});

test("empty new elements are never created (no ghost element, no history entry)", () => {
  assert.match(read("components/app/CodeBlockLayer.jsx"), /if \(data\.code\.trim\(\)\) return insertCodeBlock/);
  assert.match(read("components/app/MarkdownBoxLayer.jsx"), /if \(data\.source\.trim\(\)\) committedId = /);
});

test("alignment guides share the 6px constant and snap spatial selections", () => {
  const guides = read("components/app/AlignmentGuides.jsx");
  assert.match(guides, /snapThresholdScene\(zoom\)/);
  assert.doesNotMatch(guides, /9 \/ zoom/);
  assert.match(guides, /computeSpatialSnapForSelection/);
  assert.match(read("features/canvas/alignmentGuides.js"), /ALIGNMENT_TOLERANCE = SNAP_THRESHOLD_PX/);
  assert.match(read("styles/alignment-guides.css"), /line\.is-spatial-snap[\s\S]*stroke-width: 1;/);
});

test("options dock yields to the toolbar for a single free text element only", () => {
  const text = { id: "t", type: "text", containerId: null };
  assert.equal(isOwnedByBelowToolbar([text], null), true);
  assert.equal(isOwnedByBelowToolbar([], text), true);
  assert.equal(isOwnedByBelowToolbar([{ ...text, containerId: "r" }], null), false);
  assert.equal(isOwnedByBelowToolbar([{ id: "r", type: "rectangle" }], null), false);
  assert.equal(isOwnedByBelowToolbar([text, { ...text, id: "u" }], null), false, "multi-selection keeps the dock");
  assert.equal(isOwnedByBelowToolbar([], { ...text, containerId: "r" }), false);
  assert.equal(isOwnedByBelowToolbar([], null), false);
  assert.match(read("components/app/ToolOptionsDock.jsx"), /isOwnedByBelowToolbar\(selected, editingTextElement\)/);
});

test("scene operations are single history entries", () => {
  const src = read("features/canvas/spatialText/spatialTextScene.js");
  assert.equal((src.match(/captureUpdate: CaptureUpdateAction\.IMMEDIATELY/g) || []).length, 3);
});

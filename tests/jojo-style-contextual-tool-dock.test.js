import test from "node:test";
import { DOCK_SLOTS, ALL_CHILDREN, HIGHLIGHTER_DEFAULTS } from "../src/components/app/primaryDockModel.js";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const canvas = await readFile(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");
const dock = await readFile(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/styles/ui-modernization-toolbar-dock.css", import.meta.url), "utf8");
import { readFileSync as readFileSyncLocalImpl } from "node:fs";
const readFileSyncLocal = (rel) => readFileSyncLocalImpl(new URL(rel, import.meta.url), "utf8");
const primary = await readFile(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
const dockPositionCss = await readFile(new URL("../src/styles/canvas-top-controls.css", import.meta.url), "utf8");

test("Sketchizi mounts its own contextual tool options dock in the canvas", () => {
  assert.match(canvas, /<ToolOptionsDock apiRef=\{apiRef\} selectedElements=\{selectedElements\}/);
  assert.doesNotMatch(canvas, /<ContextualFormattingToolbar/);
});

test("one circle holds the colors, what is changed most has a button, and the rest is behind the dots", () => {
  assert.match(dock, /sketchizi-tool-options-dock/);
  assert.doesNotMatch(dock, /PropertiesPanel|properties-panel/);
  assert.doesNotMatch(dock, /label=\{compact \? "Details" : "More"\}/);
  const inline = dock.slice(dock.indexOf("const roughnessIcons = "), dock.indexOf("const detailRows = compact"));
  for (const name of ["Width: ", "Line style", "Fill pattern", "Path", "Arrowheads: ", "Start arrowhead", "Swap ends", "End arrowhead", "Sketchiness", "Round corners", "Pen pressure", "Filled", "LayerButton"]) assert.ok(inline.includes(name), name);
  for (const panel of ["width", "style", "more", "heads", "opacity", "layer"]) assert.match(dock, new RegExp(`\\n    ${panel}: \\["`), panel);
  assert.match(dock, /<OpacitySlider value=\{opacityValue\}/);
  const more = dock.slice(dock.indexOf("const detailRows = compact"), dock.indexOf("align & arrange (2 or more"));
  for (const row of ["Fill style", "Corners", "Path", "Start", "End", "Direction", "Pressure", "Sketchiness"]) assert.ok(more.includes(`<PanelRow label="${row}">`), row);
  assert.match(more, /<OpacityRow/);
  assert.ok(dock.includes("{showColor && !armedStamp && <Separator />}"), "a stamp to be placed has nothing after its color");
  const bar = dock.slice(dock.lastIndexOf('<div className="sk-opt-bar">'));
  assert.ok(bar.indexOf("<ColorButton") < bar.indexOf("{kindControls}") && bar.indexOf("<DeleteButton") < bar.indexOf("<MoreButton"));
  assert.doesNotMatch(bar, /swatches|palette/i, "no row of colors in the bar");
});

test("Excalidraw's native selection properties panel is suppressed", () => {
  assert.match(css, /\.app \.excalidraw \.App-menu__left[\s\S]*?display: none !important/);
});
test("Escape returns from contextual options to the primary selection dock", () => {
  assert.match(dock, /handleEscapeToPrimaryDock/);
  assert.match(dock, /event\.key !== "Escape"/);
  assert.match(dock, /activeTool: \{ type: "selection" \}/);
  assert.match(dock, /selectedElementIds: \{\}/);
  assert.match(dock, /setCustomTool\(null\)/);
});

test("both docks share one set of theme colors and a visible keyboard focus", () => {
  const sheet = readFileSyncLocal("../src/styles/drawing-dock.css");
  assert.match(sheet, /\n\.app \{\s*--dd-surface: #fff;/);
  assert.match(sheet, /\.app\.theme-dark \{\s*--dd-surface:/);
  assert.match(sheet, /:focus-visible,[\s\S]*?outline: 2px solid var\(--dd-accent\)/);
  const app = readFileSyncLocal("../src/App.jsx");
  assert.ok(app.indexOf("drawing-dock.css") > app.indexOf("compact-hud.css"));
});


test("widths and line styles are drawn as lines, and an unusual width keeps its own button", () => {
  assert.match(dock, /glyph: <LineSample width=\{width\}/);
  assert.match(dock, /glyph: <LineSample dash=\{value\}/);
  assert.match(dock, /widthSet = iconOnlySelection \? ICON_WIDTHS : WIDTHS;\n\s*const widths = widthSet\.includes\(strokeWidth\) \? widthSet : \[\.\.\.widthSet, strokeWidth\]/);
});


test("the primary dock is a React-owned left-edge dock anchored bottom-left on desktop", () => {
  assert.match(canvas, /\{!hudSuppressed && !dashboardOpen && <PrimaryDock/);
  assert.match(primary, /aria-label="Drawing tools"/);
  assert.doesNotMatch(canvas, /sketchiziDockPositioned|sketchiziOrientation/);
});


test("font family changes target the text element currently being edited", () => {
  assert.match(dock, /const editingTextElement = appState\.editingTextElement\?\.type === "text"/);
  assert.match(dock, /const isSelection = selected\.length > 0 \|\| Boolean\(isText && editingTextElement\?\.id\)/);
  assert.match(dock, /if \(isText && activeEditingText\?\.id\) ids\.add\(activeEditingText\.id\)/);
  assert.match(dock, /\|\| selected\[0\];[\s\S]*const first = lead \|\| editingTextElement/);
});

test("the left Primary Dock removes excess shell and group spacing without shrinking tool targets", () => {
  assert.match(css, /Primary Dock density pass/);
  assert.match(css, /width: 44px !important;[\s\S]*?padding: 3px !important/);
  assert.match(css, /\[data-sketchizi-tool-group\][\s\S]*?width: 34px !important;[\s\S]*?margin: 0 !important;[\s\S]*?padding: 0 !important/);
  assert.match(css, /\.App-toolbar\[data-sketchizi-orientation="vertical"\] \.ToolIcon__icon[\s\S]*?width: 34px !important;[\s\S]*?height: 34px !important/);
  assert.match(css, /bottom contextual dock/);
});

test("the Primary Dock has no added gap between its lock grip and Hand tool", () => {
  assert.match(css, /Remove the extra vertical gap directly between the dock lock grip and Hand tool/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\][\s\S]*?row-gap: 0 !important/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] > \.sketchizi-dock-grip[\s\S]*?margin-bottom: 0 !important/);
});

test("all nested Primary Dock wrappers use zero gaps and zero button margins", () => {
  assert.match(css, /Compact every vertical Primary Dock layer/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] > div:not\(\.sketchizi-dock-grip\)[\s\S]*?gap: 0 !important;[\s\S]*?margin: 0 !important;[\s\S]*?padding: 0 !important/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] \[data-sketchizi-tool-group\][\s\S]*?margin: 0 !important/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] \[data-sketchizi-group-start="true"\][\s\S]*?margin-top: 0 !important/);
});


test("Bucket Fill sits directly beside Eraser in the vertical Primary Dock", () => {
  assert.match(css, /Keep Bucket Fill directly adjacent to Eraser/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] > \.sketchizi-dock-quick-tools[\s\S]*?gap: 0 !important;[\s\S]*?margin: 0 !important;[\s\S]*?padding: 0 !important/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] > :has\(\+ \.sketchizi-dock-quick-tools\)[\s\S]*?margin-block: 0 !important;[\s\S]*?padding-block: 0 !important/);
});


test("vertical Primary Dock grip has no reserved 24px space above Hand", () => {
  assert.match(css, /remaining Lock\/Hand gap came from the grip's 24px flex-basis/);
  assert.match(css, /Island\.App-toolbar\[data-sketchizi-orientation="vertical"\] > \.sketchizi-dock-grip[\s\S]*?flex: 0 0 10px !important;[\s\S]*?height: 10px !important;[\s\S]*?margin: 0 !important/);
});


test("the Primary Dock lists its own tools (no native overflow control) in 12 slots; removed tools are gone", () => {
  assert.doesNotMatch(canvas, /sketchiziHideOverflowTools/);
  assert.deepEqual(DOCK_SLOTS.map((slot) => slot.id), ["selection", "hand", "shapes", "connectors", "line", "freehand", "text", "blocks", "media", "frame", "review", "eraser"]);
  const ids = ALL_CHILDREN.map((child) => child.id);
  for (const required of ["draw-to-shape", "bucketfill", "laser", "eraser"]) assert.ok(ids.includes(required), `${required} must remain in the dock`);
  for (const removed of ["ai-assist", "library"]) assert.ok(!ids.includes(removed), `${removed} must be absent`);
  assert.match(css, /\.App-toolbar > \.dropdown-menu-button[\s\S]*?display: none !important/);
});


test("shortcut letters are shown in the menus and tooltips, not on the buttons", () => {
  assert.match(primary, /className="sketchizi-tool-sidebar-key"/);
  const list = primary.slice(primary.indexOf('className="sketchizi-tool-sidebar-list"'), primary.indexOf("{openSlot && ("));
  assert.doesNotMatch(list, /sketchizi-tool-sidebar-key/);
  assert.match(primary, /tooltipLabelWithShortcuts\(shown, platform\)/);
  const model = readFileSyncLocal("../src/components/app/primaryDockModel.js");
  assert.match(model, /keyHint is ONLY set where the key really triggers the tool/);
});


test("the folded dock still shows the active tool", () => {
  assert.match(primary, /inert=\{inertAttr\(!showAll\)\}/);
  assert.match(primary, /aria-label=\{`Active tool: \$\{pillChild\.label\}\. Expand drawing tools`\}/);
  assert.match(primary, /hidden=\{showAll\}/);
  assert.match(primary, /handleExpandClick/);
  assert.doesNotMatch(canvas, /sketchizi-dock-collapse-toggle|sketchizi-primary-dock-collapsed/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");
const textDock = readFileSync(new URL("../src/components/app/textDock/TextContextDock.jsx", import.meta.url), "utf8");
const parts = readFileSync(new URL("../src/components/app/optionsBar/optionsBarParts.jsx", import.meta.url), "utf8");

test("no control of the options bar takes the focus from the text being edited", () => {
  assert.match(source, /data-tool=\{type\}[\s\S]{0,200}onMouseDown=\{keepFocus\}/, "the whole bar, for every tool");
  assert.match(parts, /export const keepFocus = \(event\) => \{[\s\S]*?event\.preventDefault\(\);/);
  for (const jsx of [textDock, parts]) for (const button of jsx.match(/<button\b[\s\S]*?<\/button>/g)) assert.match(button, /onMouseDown=\{keepFocus\}/, button.slice(0, 90));
});

test("text size is directly editable and preserves keyboard focus semantics", () => {
  assert.match(textDock, /type="text" inputMode="numeric"/);
  assert.match(textDock, /onFocus=\{\(event\) => event\.target\.select\(\)\}/);
  assert.match(textDock, /event\.key === "Enter"/);
  assert.match(textDock, /event\.key === "Escape"/);
  assert.match(textDock, /event\.key === "ArrowUp" \|\| event\.key === "ArrowDown"/);
  assert.match(textDock, /aria-label="Decrease font size"/);
  assert.match(textDock, /aria-label="Increase font size"/);
});

test("text edits resolve the live selection, not only React's props", () => {
  assert.match(source, /const liveAppState = api\.getAppState\?\.\(\) \|\| \{\}/);
  assert.match(source, /Object\.entries\(liveAppState\.selectedElementIds \|\| \{\}\)/);
  assert.match(source, /const selectedFromProps = selectedElements\.filter/);
  assert.match(source, /const liveSelectedIds = Object\.entries\(appState\.selectedElementIds \|\| \{\}\)/);
  assert.match(source, /activeEditingText\?\.id/);
});

test("nested font picker glyphs cannot bypass Excalidraw's exact properties-trigger target check", () => {
  const styles = readFileSync(new URL("../src/styles/ui-modernization-toolbar-dock.css", import.meta.url), "utf8");
  assert.match(styles, /\.properties-trigger > \*[\s\S]*?pointer-events: none !important/);
  assert.match(styles, /\.properties-trigger \*[\s\S]*?pointer-events: none !important/);
});

test("a font change goes through the shared path that only touches text elements", () => {
  assert.match(source, /const liveSelected = \(apiRef\?\.current\?\.getSceneElements\?\.\(\) \|\| \[\]\)\.filter/);
  assert.match(source, /const propTextIds = selectedFromProps[\s\S]*?element\.type === "text"/);
  assert.match(textDock, /mapTextTargets\(\(element\) => applyDockFont\(element, id, \{ measure: measureTextBlock \}\)\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const tabs = read('../src/hooks/useWorkspaceTabs.js');
const patterns = read('../src/features/canvas/canvasPatterns.jsx');
const dialog = read('../src/components/app/NewCanvasCards.jsx');
const header = read('../src/components/app/DesktopAppHeader.jsx');
const canvas = read('../src/components/app/SketchiziCanvas.jsx');
const patternCss = read('../src/styles/canvas-style-patterns.css');

test('Ruled Paper is no longer a canvas pattern anywhere', () => {
  assert.doesNotMatch(patterns, /ruled/i);
  assert.doesNotMatch(header, /ruled/i);
  assert.doesNotMatch(canvas, /"ruled"/);
  assert.doesNotMatch(patternCss, /ruled/i);
  assert.doesNotMatch(app, /"dots", "ruled"/);
});

test('the View panel has every pattern; a new canvas asks what is drawn, with the three plain backgrounds', () => {
  const choices = readFileSync(new URL("../src/components/app/CanvasStyleChoices.jsx", import.meta.url), "utf8");
  assert.match(header, /<CanvasStyleChoices /);
  assert.match(choices, /import \{ CANVAS_PATTERN_OPTIONS, PatternThumb \} from "..\/..\/features\/canvas\/canvasPatterns.jsx"/);
  for (const name of ["Blank canvas", "Process flow", "Database / ERD", "System architecture", "Dots", "Grid", "Plain"]) assert.ok(dialog.includes(`"${name}"`), name);
  for (const id of dialog.match(/(?<=template: ")[^"]+/g)) assert.ok(read("../src/features/design/templates/templateList.js").includes(`row("${id}"`), id);
  assert.match(dialog, /Snap to grid/);
  assert.match(dialog, /leave\(\); onBrowse\?\.\(\);[\s\S]{0,60}Browse all templates/);
});

test('new Infinity tabs ask for a grid, file-opening tabs do not', () => {
  assert.match(tabs, /requestedMode === "infinity" && gridSetup \? \{ gridSetupPending: true \}/);
  assert.match(tabs, /createCanvasTab\(\{ name: label \|\| undefined, type, gridSetup: false, extra \}\)/);
  assert.match(app, /createCanvasTab\(\{ gridSetup: false \}\)/);
  assert.match(app, /tab\.gridSetupPending && getWorkspaceTabMode\(tab\) === "canvas"/);
});

test('the chosen grid is stored on the tab and the pending flag cleared', () => {
  assert.match(app, /const \{ gridSetupPending: _done, \.\.\.rest \} = tab;/);
  assert.match(app, /\{ \.\.\.rest, grid: \{ style, enabled \} \}/);
  assert.match(app, /const tabGrid = canvasTabsRef\.current\.find\(\(tab\) => tab\.id === activeCanvasId\)\?\.grid;/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const tabs = read('../src/hooks/useWorkspaceTabs.js');
const patterns = read('../src/features/canvas/canvasPatterns.jsx');
const dialog = read('../src/components/app/GridSetupDialog.jsx');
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

test('header popover and new-tab picker share one pattern list', () => {
  const choices = readFileSync(new URL("../src/components/app/CanvasStyleChoices.jsx", import.meta.url), "utf8");
  assert.match(header, /<CanvasStyleChoices /);
  assert.match(choices, /import \{ CANVAS_PATTERN_OPTIONS, PatternThumb \} from "..\/..\/features\/canvas\/canvasPatterns.jsx"/);
  assert.match(dialog, /CANVAS_PATTERN_OPTIONS/);
  assert.match(dialog, /value: "blank"/);
  assert.match(dialog, /Snap to grid/);
  assert.match(dialog, /Start Drawing/);
  assert.match(dialog, /confirm\(\); onOpenTemplates\?\.\(\);[\s\S]{0,60}Browse templates/);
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

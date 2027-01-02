import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dotColors,
  dotGridPattern,
  spotlightCenter,
  spotlightElementCenter,
  spotlightGridPattern,
  workspaceCoarseGridPattern,
  workspaceFocusRect,
} from '../src/features/canvas/gridSpotlight.js';

const canvas = readFileSync(new URL('../src/components/app/SketchiziCanvas.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/grid-spotlight.css', import.meta.url), 'utf8');
const entry = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');

test('fine grid has no focus on empty idle canvas; coarse grid remains visible', () => {
  assert.equal(workspaceFocusRect({ elements: [], width: 1280, height: 800 }), null);
  assert.deepEqual(workspaceFocusRect({ elements: [], anchor: { x: 640, y: 400 }, width: 1280, height: 800 }), {
    left: 300, top: 165, width: 680, height: 470,
  });
  assert.match(css, /sketchizi-grid-spotlight::before\s*\{\s*inset: 0;/);
  assert.match(css, /\.sketchizi-grid-spotlight::after\s*\{[^}]*opacity: 0;/s);
  assert.match(css, /\.sketchizi-grid-spotlight\.has-focus::after\s*\{\s*opacity: 1;/);
});

test('rectangular fine grid expands around document content but stays inside the viewport', () => {
  const shape = { x: 500, y: 300, width: 100, height: 70 };
  const rect = workspaceFocusRect({ elements: [shape], width: 1280, height: 800 });
  assert.deepEqual(rect, { left: 210, top: 100, width: 680, height: 470 });
  const large = workspaceFocusRect({
    elements: [{ x: -100, y: -200, width: 3000, height: 2800 }],
    width: 1280, height: 800,
  });
  assert.ok(large.left >= 0 && large.top >= 0);
  assert.ok(large.left + large.width <= 1280 && large.top + large.height <= 800);
  assert.equal(large.width, Math.round(1280 * 0.94));
  assert.equal(large.height, Math.round(800 * 0.90));
  assert.equal(workspaceFocusRect({ elements: [shape], width: 0, height: 800 }), null);
});

test('selection overrides whole document bounds and pan/zoom move the focus rectangle', () => {
  const selected = { x: 100, y: 200, width: 80, height: 40 };
  const farAway = { x: 9000, y: 9000, width: 100, height: 100 };
  const rect = workspaceFocusRect({
    elements: [selected, farAway],
    selectedElements: [selected],
    state: { zoom: { value: 2 }, scrollX: -10, scrollY: 30 },
    width: 1200, height: 800,
  });
  assert.equal(rect.width, 680);
  assert.equal(rect.height, 470);
  assert.equal(rect.left, 0);
  assert.ok(rect.top >= 0);
  assert.deepEqual(spotlightElementCenter(selected, { zoom: 2, scrollX: -10, scrollY: 30 }), { x: 260, y: 500 });
  assert.deepEqual(spotlightCenter(undefined, undefined, 1000, 600), { x: 500, y: 300 });
});

test('rectangle scales down on mobile without overflowing the screen', () => {
  const r = workspaceFocusRect({ width: 390, height: 740, anchor: { x: 382, y: 680 } });
  assert.ok(r.left >= 0 && r.top >= 0);
  assert.ok(r.width <= 390 * 0.94 + 1);
  assert.ok(r.height <= 740 * 0.90 + 1);
  assert.ok(r.left + r.width <= 390);
  assert.ok(r.top + r.height <= 740);
});

test('coarse and fine grid patterns preserve world origin while panning and zooming', () => {
  assert.deepEqual(spotlightGridPattern({ gridSize: 20, zoom: 1, scrollX: -5, scrollY: 8 }), { spacing: 8, offsetX: 3, offsetY: 0 });
  assert.deepEqual(workspaceCoarseGridPattern({ gridSize: 20, zoom: 1, scrollX: -5, scrollY: 8 }), { spacing: 80, offsetX: 75, offsetY: 8 });
  assert.deepEqual(workspaceCoarseGridPattern({ gridSize: 20, zoom: 2, scrollX: 10, scrollY: -10 }), { spacing: 160, offsetX: 20, offsetY: 140 });
  assert.equal(spotlightGridPattern({ gridSize: 20, zoom: 0.1 }).spacing, 4);
  assert.equal(spotlightGridPattern({ gridSize: 20, zoom: 10 }).spacing, 32);
});

test('visual layers are rectangular, softly faded, and never intercept input', () => {
  assert.match(entry, /import "\.\/styles\/grid-spotlight\.css"/);
  assert.match(canvas, /layer\.className = "sketchizi-grid-spotlight"/);
  assert.match(canvas, /layer\.setAttribute\("aria-hidden", "true"\)/);
  assert.match(css, /pointer-events: none !important/);
  assert.match(css, /sketchizi-grid-spotlight::before/);
  assert.match(css, /sketchizi-grid-spotlight::after/);
  assert.match(css, /linear-gradient\(to right,/);
  assert.match(css, /linear-gradient\(to bottom,/);
  assert.match(css, /mask-composite: intersect/);
  assert.match(css, /-webkit-mask-composite: source-in/);
  assert.match(css, /--sk-grid-focus-width/);
  assert.match(css, /--sk-grid-focus-height/);
  assert.doesNotMatch(css, /clip-path:\s*circle/);
  assert.match(css, /\.app\.theme-dark \.desktop-canvas-region,\s*\.app\.theme-light \.desktop-canvas-region\s*\{[^}]*background-image: none !important;/s);
});

test('focus stays centered on content even if the last pointer location is elsewhere', () => {
  const shape = { x: 700, y: 320, width: 240, height: 160 };
  const r = workspaceFocusRect({ elements: [shape], anchor: { x: 20, y: 20 }, width: 1400, height: 900 });
  assert.ok(r.left <= 700 && r.left + r.width >= 940);
  assert.ok(r.top <= 320 && r.top + r.height >= 480);
  assert.ok(r.left > 100 && r.top > 100);
  const reversed = workspaceFocusRect({ elements: [{ x: 940, y: 480, width: -240, height: -160 }], width: 1400, height: 900 });
  assert.deepEqual(reversed, r);
});

test('a single rectangle or frame is the hard focus boundary, never outside it', () => {
  const rectangle = { type: 'rectangle', x: 655, y: 268, width: 320, height: 286 };
  const rect = workspaceFocusRect({ elements: [rectangle], width: 1720, height: 860, anchor: { x: 1400, y: 800 } });
  assert.deepEqual(rect, { left: 655, top: 268, width: 320, height: 286 });
  const frame = workspaceFocusRect({ elements: [{ ...rectangle, type: 'frame' }], width: 1720, height: 860 });
  assert.deepEqual(frame, rect);
  const clipped = workspaceFocusRect({ elements: [{ ...rectangle, x: -20, y: -10 }], width: 1720, height: 860 });
  assert.deepEqual(clipped, { left: 0, top: 0, width: 300, height: 276 });
});

test('the dots sit on the canvas: they move with it and keep their place while zooming', () => {
  const near = (value, step) => { const rest = ((value % step) + step) % step; return Math.min(rest, step - rest) < 1e-6; };
  for (const zoom of [0.1, 0.4, 0.69, 0.71, 1, 1.5, 3, 30]) for (const scrollX of [0, 3, -47.5, 1234]) for (const ratio of [1, 1.25, 2]) for (const gridModeEnabled of [false, true]) {
    const dots = dotGridPattern({ zoom: { value: zoom }, scrollX, scrollY: -scrollX, gridSize: 20, gridModeEnabled }, ratio);
    const step = (gridModeEnabled ? 20 : 16) * zoom; // with "Snap to grid" on, the dots are the steps
    assert.ok(dots.spacing >= 8, `${zoom}: ${dots.spacing}`);
    const doubled = Math.log2(dots.spacing / step);
    assert.ok(near(doubled, 1) && doubled > -1e-6, 'only doubled, so no dot moves to a new place; zooming in adds none');
    // The canvas's own 0,0 always has a dot, to half a screen pixel; the dot itself is on whole ones.
    for (const [offset, scroll] of [[dots.offsetX, scrollX], [dots.offsetY, -scrollX]]) {
      const away = (((offset + dots.dot / 2 - scroll * zoom) % dots.spacing) + dots.spacing * 1.5) % dots.spacing - dots.spacing / 2;
      assert.ok(Math.abs(away) <= 0.5 / ratio + 1e-6, `${away}`);
      assert.ok(near(offset * ratio, 1));
    }
    assert.ok(near(dots.dot * ratio, 1) && dots.dot > 1.5 && dots.dot <= 2.4);
  }
});

test('the dots are lighter than a dark canvas and darker than a light one, whatever the theme', () => {
  const level = (rgb) => Number(rgb.match(/\d+/)[0]);
  const dark = dotColors('#16181d'), board = dotColors('#1b382f'), light = dotColors('#ffffff');
  assert.equal(dark.blend, 'lighten'); assert.equal(board.blend, 'lighten'); assert.equal(light.blend, 'darken');
  assert.ok(level(dark.dot) > 0x16);
  assert.ok(level(light.dot) < 0xf8 && level(light.dot) > 0xd0);
  assert.deepEqual(dotColors(null), light);
});

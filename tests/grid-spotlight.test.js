import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dotColors,
  dotGridPattern,
  lineColor,
  lineGridPattern,
  lineStrength,
  spotlightGridPattern,
  workspaceCoarseGridPattern,
} from '../src/features/canvas/gridSpotlight.js';

const canvas = readFileSync(new URL('../src/components/app/SketchiziCanvas.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/styles/grid-spotlight.css', import.meta.url), 'utf8');
const patterns = readFileSync(new URL('../src/styles/canvas-style-patterns.css', import.meta.url), 'utf8');
const entry = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');

test('coarse and fine grid patterns preserve world origin while panning and zooming', () => {
  assert.deepEqual(spotlightGridPattern({ gridSize: 20, zoom: 1, scrollX: -5, scrollY: 8 }), { spacing: 8, offsetX: 3, offsetY: 0 });
  assert.deepEqual(workspaceCoarseGridPattern({ gridSize: 20, zoom: 1, scrollX: -5, scrollY: 8 }), { spacing: 80, offsetX: 75, offsetY: 8 });
  assert.deepEqual(workspaceCoarseGridPattern({ gridSize: 20, zoom: 2, scrollX: 10, scrollY: -10 }), { spacing: 160, offsetX: 20, offsetY: 140 });
  assert.equal(spotlightGridPattern({ gridSize: 20, zoom: 0.1 }).spacing, 4);
  assert.equal(spotlightGridPattern({ gridSize: 20, zoom: 10 }).spacing, 32);
});

test('the grid layer never intercepts input; Focus fades out softly from the middle, and only Grid is a background pattern', () => {
  assert.match(entry, /import "\.\/styles\/grid-spotlight\.css"/);
  assert.match(canvas, /layer\.className = "sketchizi-grid-spotlight"/);
  assert.match(canvas, /layer\.setAttribute\("aria-hidden", "true"\)/);
  assert.match(css, /pointer-events: none !important/);
  assert.match(css, /sketchizi-grid-spotlight::before\s*\{\s*inset: 0;/);
  assert.doesNotMatch(css, /sketchizi-grid-spotlight[^{]*::after/);
  assert.match(patterns, /is-focus-style > \.sketchizi-lines-detail \{[^}]*mask-image: radial-gradient/s);
  assert.match(patterns, /:is\(\.is-dots-style, \.is-focus-style, \.is-local-style\)::before \{\s*display: none !important/);
  assert.match(css, /\.app\.theme-dark \.desktop-canvas-region,\s*\.app\.theme-light \.desktop-canvas-region\s*\{[^}]*background-image: none !important;/s);
});

test('the lines of Focus and Local sit on the steps of the dots, and none jumps while zooming', () => {
  for (const zoom of [0.1, 0.3, 0.56, 1, 2, 10]) for (const gridModeEnabled of [false, true]) {
    const { step, fade } = lineGridPattern({ zoom: { value: zoom }, gridSize: 20, gridModeEnabled });
    assert.ok(step * zoom >= 9);
    assert.equal(Math.log2(step / (gridModeEnabled ? 20 : 16)) % 1, 0, 'only doubled');
    assert.ok(fade >= 0 && fade <= 1);
  }
  assert.deepEqual(lineGridPattern({ zoom: 1 }), { step: 16, fade: 1 });
  // Where every second line is left out, those that stay look the same just before and just after.
  const at = (zoom, place, fine) => { const { step, fade } = lineGridPattern({ zoom }); return place % step ? 0 : lineStrength(place / step, fade, fine); };
  for (let place = 0; place < 16 * 64; place += 16) for (const fine of [true, false]) {
    assert.ok(Math.abs(at(0.56251, place, fine) - at(0.56249, place, fine)) < 0.001, `line at ${place}`);
  }
});

test('small squares are only where the focus is, and every line there is stronger', () => {
  for (let index = 0; index < 16; index += 1) assert.ok(lineStrength(index, 1, true) > lineStrength(index, 1, false));
  assert.deepEqual([0, 1, 2, 3, 4].map((index) => lineStrength(index, 1, false) > 0), [true, false, false, false, true]);
  const level = (rgb) => Number(rgb.match(/\d+/)[0]);
  assert.ok(level(lineColor('#121212', 2)) > level(lineColor('#121212', 1)) && level(lineColor('#121212', 1)) > 0x12);
  assert.ok(level(lineColor('#ffffff', 2)) < level(lineColor('#ffffff', 1)) && level(lineColor('#ffffff', 2)) > 190);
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const feedback = readFileSync(new URL('../src/styles/canvas-feedback-overlays.css', import.meta.url), 'utf8');
const entry = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');

test('toast is fixed below the header instead of overlapping the bottom toolbar', () => {
  assert.match(entry, /import "\.\/styles\/canvas-feedback-overlays\.css"/);
  assert.match(feedback, /\.excalidraw \.Toast\s*\{[^}]*position: fixed !important;[^}]*top: calc\([^}]*\) !important;[^}]*bottom: auto !important;/s);
  assert.match(feedback, /\.Toast__message/);
  assert.match(feedback, /max-width: min\(440px, calc\(100vw - 32px\)\)/);
});


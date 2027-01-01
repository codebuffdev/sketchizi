import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('a first visit starts with dots; a stored pattern is kept, an unknown one becomes the plain Grid', () => {
  assert.match(
    app,
    /return \["normal", "focus", "local", "dots"\]\.includes\(stored\) \? stored : "normal";/
  );
  assert.match(app, /if \(stored === null\) return "dots";/);
});

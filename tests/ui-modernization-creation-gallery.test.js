import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const screen = readFileSync(new URL('../src/features/design/ui/CreateDesignScreen.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/features/design/ui/templates-screen.css', import.meta.url), 'utf8');

test('the templates say how many were found, and offer a way back when none was', () => {
  assert.match(screen, /className="templates-count" role="status"/);
  assert.match(screen, /type="search".*aria-label="Search templates"/);
  assert.match(screen, /setQuery\(""\); setGroup\("all"\)/);
  assert.match(screen, /Show all/);
});

test('cards show focus, hover, both themes, phones and reduced motion', () => {
  for (const selector of ['.templates-card:hover', '.templates-screen button:focus-visible', '.templates-search input:focus', '.templates-screen.is-dark']) {
    assert.ok(css.includes(selector), `missing expected selector: ${selector}`);
  }
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media \(max-width: 640px\)/);
});

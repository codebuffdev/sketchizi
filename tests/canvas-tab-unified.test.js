import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/canvas-tab-unified.css");
const app = read("src/App.jsx");
const tabs = read("src/components/app/CanvasTabs.jsx");

test("unified tab sheet loads after v3 and before the compact/responsive sheets", () => {
  const v3 = app.indexOf("canvas-tabs-v3.css");
  const unified = app.indexOf("canvas-tab-unified.css");
  const compact = app.indexOf("compact-hud.css");
  assert.ok(v3 > -1 && unified > v3 && compact > unified);
});

test("the active pill is content-sized with a single 24px control grid", () => {
  assert.match(css, /--tu-btn: 24px/);
  assert.match(css, /--tu-icon: 14px/);
  assert.doesNotMatch(css, /min-width: 155px/);
  assert.match(css, /> \.canvas-tab \{\s*flex: 0 1 auto !important;/);
});

test("rest state collapses secondary controls and the divider by width, and hover/focus/open states reopen them", () => {
  assert.match(css, /@media \(hover: hover\)/);
  assert.match(css, /\.canvas-tab-cluster-divider\s*\)\s*\{[^}]*width: 0 !important/);
  assert.match(css, /:is\(:hover, :focus-within, :has\(\[aria-expanded="true"\]/);
  assert.match(css, /canvas-tab-rename-input/);
});

test("the pin on the active tab is a line glyph, not the colour emoji", () => {
  const pinButton = tabs.slice(tabs.indexOf('className={`canvas-tab-pin'), tabs.indexOf("canvas-tab-cluster-divider"));
  assert.match(pinButton, /<PinGlyph \/>/);
  assert.doesNotMatch(pinButton, /📌/);
});

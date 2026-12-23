import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const css = read("src/styles/canvas-tabs-graphite.css");
const app = read("src/App.jsx");

test("the collapsed choice is persisted and tolerates blocked storage", () => {
  assert.match(tabs, /sketchizi\.tabs\.collapsed/);
  assert.match(tabs, /localStorage\.getItem\(COLLAPSE_KEY\) === "1"/);
  assert.match(tabs, /localStorage\.setItem\(COLLAPSE_KEY/);
  assert.equal((tabs.match(/catch \{/g) || []).length >= 2, true);
});

test("collapsing shows only the active tab and never with a single tab", () => {
  assert.match(tabs, /collapsedPref && tabs\.length > 1/);
  assert.match(tabs, /if \(collapsed\) return \[tabs\.find\(\(tab\) => tab\.id === activeId\) \|\| tabs\[0\]\]/);
});

test("a hidden tab needing attention gets a dot on +N and does not expand the bar", () => {
  assert.match(tabs, /hiddenAttention/);
  assert.match(tabs, /canvas-tabs-overflow-dot is-\$\{hiddenAttention\}/);
  const effects = tabs.slice(tabs.indexOf("hiddenAttention"));
  assert.doesNotMatch(effects, /setCollapsed\(false\)/);
});

test("the toggle is an accessible, pressed-state button and the Graphite tab styles are loaded", () => {
  assert.match(tabs, /aria-label=\{collapsed \? "Expand tab bar" : "Collapse tab bar"\}/);
  assert.match(tabs, /aria-pressed=\{collapsed\}/);
  assert.match(css, /\.canvas-tabs-collapse/);
  assert.match(css, /canvas-tabs-overflow-dot\.is-error/);
  assert.match(app, /canvas-tabs-graphite\.css/);
});

test("the active tab is an outlined pill, not underlined", () => {
  assert.doesNotMatch(css, /is-active::after/);
  assert.match(css, /\.canvas-tab-item\.is-active \{\s*background: var\(--gt-raised\);\s*box-shadow: inset 0 0 0 1px var\(--gt-raised-border\);/);
});

test("the arrow points where the tabs will go: > shows all tabs, < folds them away", () => {
  const source = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");
  assert.match(source, /title=\{collapsed \? "Show all tabs" : "Collapse to the active tab"\}/);
  assert.match(source, /d=\{collapsed \? "m6 4 4 4-4 4" : "m10 4-4 4 4 4"\}/);
});

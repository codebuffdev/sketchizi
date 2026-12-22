import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const tabs = read("../src/components/app/CanvasTabs.jsx");
const css = read("../src/styles/canvas-tab-stable.css");
const app = read("../src/App.jsx");

test("the active tab's secondary controls live in one container, in their original order", () => {
  const open = tabs.indexOf('className="canvas-tab-actions"');
  assert.ok(open > 0);
  const order = ["activeQuickSaveAction", "canvas-tab-inline-badge", "activeDownloadAction", "canvas-tab-inline-rename", "canvas-tab-pin$"]
    .map((needle) => tabs.indexOf(needle, open));
  assert.ok(order.every((i) => i > 0) && order.every((i, n) => n === 0 || order[n - 1] < i), "quick save, history, download, rename, pin");
  // the options dropdown is always visible, inline in the tab, before the hover strip
  const inline = tabs.indexOf('className="canvas-tab-inline-tools"');
  const trigger = tabs.indexOf("canvas-tab-menu-trigger", inline);
  assert.ok(inline > 0 && inline < trigger && trigger < open);
  assert.ok(tabs.indexOf("canvas-tab-close", tabs.indexOf("canvas-tab-cluster-divider")) > 0, "the close button stays outside the container");
});

test("a pinned tab keeps its pin inline so the pinned state is visible at rest", () => {
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && \(activeId === tab\.id \|\| pinned\) && pinned && \(/);
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && \(activeId === tab\.id \|\| pinned\) && !pinned && \(/);
});

test("where hover exists the container floats and takes no layout space", () => {
  const hover = css.slice(css.indexOf("@media (hover: hover), (max-width: 1279.98px) {"));
  assert.match(hover, /> \.canvas-tab-actions \{[^}]*position: absolute;[^}]*top: calc\(100% \+ 6px\);/s);
  assert.match(hover, /visibility: hidden;/);
  assert.match(css, /\.canvas-tab-item\.is-active > \.canvas-tab-actions \{ display: contents; \}/, "wide touch screens keep the old inline layout");
});

test("nothing on hover or focus may change the active tab's own width", () => {
  const hover = css.slice(css.indexOf("@media (hover: hover), (max-width: 1279.98px) {"));
  assert.match(hover, /> \.canvas-tab-cluster-divider \{ display: none !important; \}/);
  // the strip opens on hover, keyboard focus or an open popover, never by growing the tab
  assert.match(hover, /:hover,\s*:focus-visible,\s*:has\(:focus-visible\),/);
  assert.doesNotMatch(hover, /flex-basis: var\(--tu-btn\)/);
  assert.doesNotMatch(hover, /\.canvas-tab-item\.is-active:is\(:hover, :focus-within/, "the old :focus-within trigger left the tab stuck open after a click");
});

test("the stylesheet loads before the Graphite skin and the final sheet", () => {
  const stable = app.indexOf('canvas-tab-stable.css"');
  const graphite = app.indexOf('canvas-tabs-graphite.css"');
  const last = app.indexOf('responsive-fluid.css"');
  assert.ok(stable > 0 && stable < graphite && graphite < last);
});

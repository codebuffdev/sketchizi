import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const css = read("src/styles/canvas-tab-refined.css");
const app = read("src/App.jsx");

test("the pin button is only rendered on the active tab or an already pinned tab", () => {
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && \(activeId === tab\.id \|\| pinned\) &&/);
});

test("pin is still reachable from the right-click menu", () => {
  assert.match(tabs, /Pin tab/);
  assert.match(tabs, /onContextMenu=\{\(event\) => \{\s*if \(tab\.isTodoTab \|\| !onTogglePin\) return;/);
});

test("inactive tabs swap the status dot for the close button on hover", () => {
  assert.match(css, /:not\(\.is-active\):not\(\.is-pinned\):is\(:hover, :focus-within\) :is\(\.canvas-tab-status-dot, \.canvas-tab-sync\) \{\s*opacity: 0;/);
  assert.match(css, /\.canvas-tab-pin \{ display: none !important; \}/);
});

test("the refinement sheet loads after canvas-tabs-v2.css and before the final sheet", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("canvas-tabs-v2.css") < at("canvas-tab-refined.css"));
  assert.ok(at("canvas-tab-refined.css") < at("responsive-fluid.css"));
});

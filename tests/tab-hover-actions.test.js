import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = read("src/components/app/CanvasTabs.jsx");
const css = read("src/styles/canvas-tabs-graphite.css");
const app = read("src/App.jsx");

test("the pin button is only rendered on an already pinned tab", () => {
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && pinned && \(/);
});

test("pin is still reachable from the right-click menu", () => {
  assert.match(tabs, /onContextMenu=\{\(event\) => \{\s*if \(!activeMenu\) return;[\s\S]{0,80}openTabMenu\(tab\.id\);/, "the same menu as the arrow");
  assert.match(read("src/components/app/SavePanel.jsx"), /"Unpin this tab" : "Pin this tab"/);
});

test("inactive tabs keep a fixed width: close is always there and only gets stronger on hover", () => {
  assert.match(css, /:not\(\.is-active\) > \.canvas-tab-close \{ opacity: \.7; \}/);
  assert.match(css, /\.canvas-tab:not\(\.is-active\) \.canvas-tab-status-dot\.is-saved \{ display: none; \}/);
});

test("the Graphite sheet loads after canvas-tab-stable.css and before the final sheet", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("canvas-tab-stable.css") < at("canvas-tabs-graphite.css"));
  assert.ok(at("canvas-tabs-graphite.css") < at("responsive-fluid.css"));
});

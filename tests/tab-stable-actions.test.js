import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const tabs = read("../src/components/app/CanvasTabs.jsx");
const css = read("../src/styles/canvas-tab-stable.css");
const app = read("../src/App.jsx");

const header = read("../src/components/app/DesktopAppHeader.jsx");

test("a tab holds only its name, the options chevron, a pin when pinned, and close", () => {
  const item = tabs.slice(tabs.indexOf('className="canvas-tab-inline-tools"'), tabs.indexOf('className="canvas-tab-context-menu"'));
  const order = ["canvas-tab-menu-trigger", "canvas-tab-inline-rename", "{activeId === tab.id && !tab.isTodoTab && activeHistory}", "canvas-tab-pin is-pinned", "canvas-tab-close"].map((needle) => item.indexOf(needle));
  assert.ok(order.every((i, n) => i > 0 && (n === 0 || order[n - 1] < i)), String(order));
  assert.equal(item.split("<button").length - 1, 3, "chevron, unpin and close are the only buttons");
  assert.doesNotMatch(tabs + css, /canvas-tab-actions|canvas-tab-strip-shift/, "no floating strip of icons");
});

test("everything the strip offered is in the tab's one menu", () => {
  const menu = header.slice(header.indexOf("activeMenu={"), header.indexOf("activeHistory={"));
  const order = ['aria-label="This tab"', 'aria-label="Rename canvas"', '"Unpin tab" : "Pin tab"', "<VersionHistoryRow", 'aria-label="Save and sync"', "cloudRow.run()", 'aria-label="Download and export"', "<CanvasTabDownload", "Export studio..."].map((needle) => menu.indexOf(needle));
  assert.ok(order.every((i, n) => i > 0 && (n === 0 || order[n - 1] < i)), String(order));
});

test("a pinned tab shows its pin, and the menu respects the pin limit", () => {
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && pinned && \(/);
  assert.match(tabs, /blocked: !activeTabPinned && atPinLimit/);
  assert.match(header, /aria-disabled=\{pin\.blocked \|\| undefined\} title=\{pin\.blocked \? PIN_LIMIT_MESSAGE/);
});

test("nothing may change the active tab's own size: renaming lies over it, history takes no room", () => {
  assert.match(css, /\.canvas-tab-item\.is-active \{ position: relative; \}/);
  assert.match(css, /> \.canvas-tab-inline-rename \{[^}]*position: absolute;/s);
  assert.match(css, /> \.canvas-start-date-wrap--tab \{ display: none !important; \}/);
  assert.match(css, /> \.canvas-tab-cluster-divider \{ display: none !important; \}/);
  assert.doesNotMatch(css, /:hover|:focus/, "hover and focus change nothing here");
  const wco = read("../src/styles/window-controls-overlay.css");
  assert.doesNotMatch(wco, /\.canvas-tab-item\.is-active:is\(:hover[^{]*\{ max-width/, "the installed app's title bar tab does not grow either");
});

test("the chevron's hover and open tint stays inside the tab, at any button height", () => {
  const skin = read("../src/styles/canvas-tabs-graphite.css");
  assert.match(skin, /\.is-active \.canvas-tab-menu-trigger \{ position: relative; background: none;/);
  assert.match(skin, /\.is-active \.canvas-tab-menu-trigger::before \{[^}]*width: 20px;\s*height: 20px;\s*margin: auto;/s);
});

test("the stylesheet loads before the Graphite skin and the final sheet", () => {
  const stable = app.indexOf('canvas-tab-stable.css"');
  const graphite = app.indexOf('canvas-tabs-graphite.css"');
  const last = app.indexOf('responsive-fluid.css"');
  assert.ok(stable > 0 && stable < graphite && graphite < last);
});

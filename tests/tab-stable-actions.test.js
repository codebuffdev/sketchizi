import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const tabs = read("../src/components/app/CanvasTabs.jsx");
const css = read("../src/styles/canvas-tab-stable.css");
const app = read("../src/App.jsx");

const header = read("../src/components/app/DesktopAppHeader.jsx");

test("a tab holds only its name, the dot with its arrow, a pin when pinned, and close", () => {
  const item = tabs.slice(tabs.indexOf("{/* The dot says whether it is saved"), tabs.indexOf("const tabIcon ="));
  const order = ["ob-save", "canvas-tab-inline-rename", "{activeId === tab.id && !tab.isTodoTab && activeHistory}", "canvas-tab-pin is-pinned", "canvas-tab-close"].map((needle) => item.indexOf(needle));
  assert.ok(order.every((i, n) => i > 0 && (n === 0 || order[n - 1] < i)), String(order));
  assert.equal(item.split("<button").length - 1, 3, "the arrow, unpin and close are the only buttons");
  assert.doesNotMatch(tabs + css, /canvas-tab-actions|canvas-tab-strip-shift/, "no floating strip of icons");
});

test("everything the strip offered is in the tab's one menu", () => {
  const menu = header.slice(header.indexOf("activeMenu={"), header.indexOf("activeHistory={"));
  for (const part of ["<SavePanel", "places={savePlaces}", "onRename=", "pin={savePin}", "onSlides=", "onBackup={onDownloadRecoveryBackup}", "<VersionHistoryRow", "foldBar"]) assert.ok(menu.includes(part), part);
});

test("a pinned tab shows its pin, and the menu respects the pin limit", () => {
  assert.match(tabs, /onTogglePin && !tab\.isTodoTab && pinned && \(/);
  assert.match(header, /blocked: !activeWorkspaceTab\?\.pinned && pinnedCount >= MAX_PINNED_TABS/);
  assert.match(read("../src/components/app/SavePanel.jsx"), /title=\{pin\.blocked \? pin\.message/);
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

test("the arrow is lower than the tab, so its hover never paints over the tab's edge", () => {
  assert.match(read("../src/styles/one-bar.css"), /\.canvas-tab-item > \.ob-save\.ob-save \{[^}]*height: 24px;/);
});

test("the stylesheet loads before the Graphite skin and the final sheet", () => {
  const stable = app.indexOf('canvas-tab-stable.css"');
  const graphite = app.indexOf('canvas-tabs-graphite.css"');
  const last = app.indexOf('responsive-fluid.css"');
  assert.ok(stable > 0 && stable < graphite && graphite < last);
});

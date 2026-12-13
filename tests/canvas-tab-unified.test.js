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

test("the chapter badge is rendered in the top-controls row, outside the tab dock", () => {
  const header = read("src/components/app/DesktopAppHeader.jsx");
  const controls = header.indexOf('className="desktop-app-top-controls"');
  const badge = header.indexOf('className="desktop-app-chapter-badge"');
  const tabsEnd = header.indexOf("showAddButton");
  assert.ok(badge > controls && controls > tabsEnd);
  assert.equal(header.split('className="desktop-app-chapter-badge"').length - 1, 1);
});

test("the new-canvas menu opens rightwards and is clamped inside the window", () => {
  assert.match(css, /canvas-tabs-create-menu,[^{]*canvas-tabs-closed-menu \{\s*left: 0;\s*right: auto;/);
  assert.match(tabs, /window\.innerWidth - width - margin/);
});

test("in Markdown zen mode the AI button lives in the bottom bar, not as a top-right capsule over the minimap", () => {
  const appSrc = read("src/App.jsx");
  const zen = read("src/components/app/ZenHud.jsx");
  const md = read("src/features/markdown/MarkdownTab.jsx");
  assert.match(appSrc, /showZenAiCapsule=\{!isMarkdownTabActive\}/);
  assert.match(zen, /showZenAiCapsule && <button/);
  assert.match(md, /isZen && onToggleAi/);
  assert.match(appSrc, /onToggleAi=\{toggleAiAsk\}\s*\n\s*\/>/);
});

test("the welcome chooser is never opened automatically over restored tabs", () => {
  const appSrc = read("src/App.jsx");
  assert.match(appSrc, /if \(!tabsReadyRef\.current\) return;/);
  assert.match(appSrc, /if \(hasOpenTabsRef\.current\) \{ startupChoiceMadeRef\.current = true; return; \}/);
  assert.match(appSrc, /startupAutoOpenRef\.current = true; setStartupChooserOpen\(true\)/);
  assert.match(appSrc, /!startupAutoOpenRef\.current \|\| !hasOpenTabsRef\.current/);
});

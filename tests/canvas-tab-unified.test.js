import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/canvas-tabs-graphite.css");
const app = read("src/App.jsx");
const tabs = read("src/components/app/CanvasTabs.jsx");

test("the Graphite tab sheet loads after the stable sheet and before the compact/responsive sheets", () => {
  const stable = app.indexOf("canvas-tab-stable.css");
  const graphite = app.indexOf("canvas-tabs-graphite.css");
  const compact = app.indexOf("compact-hud.css");
  assert.ok(stable > -1 && graphite > stable && compact > graphite);
});

test("the retired tab layers are gone: not imported, not on disk", () => {
  for (const name of ["canvas-tab-pill-redesign", "canvas-tab-track-redesign", "canvas-tabs-v2", "canvas-tab-refined", "canvas-tabs-v3", "canvas-tab-unified", "canvas-tab-v4"]) {
    assert.ok(!app.includes(`${name}.css`), name);
    assert.throws(() => read(`src/styles/${name}.css`), name);
  }
});

test("the active tab is content-sized and never shrinks; inactive tabs share the remaining room", () => {
  assert.match(css, /> \.canvas-tab-item\.is-active \{ flex: 0 0 auto; max-width: 280px; \}/);
  assert.match(css, /> \.canvas-tab-item:not\(\.is-active\) \{ flex: 0 1 auto; min-width: 96px; max-width: 204px; \}/);
});

test("close shows on every tab, quieter on inactive ones until hover or focus", () => {
  assert.match(css, /@media \(hover: hover\) \{[^}]*:not\(\.is-active\) > \.canvas-tab-close \{ opacity: \.7; \}[^}]*:is\(:hover, :focus-within\) > \.canvas-tab-close \{ opacity: 1; \}/s);
  assert.match(css, /@media \(hover: none\) \{[^}]*> \.canvas-tab-close \{ opacity: 1; \}/s);
});

test("the pin on a pinned tab is a line glyph, not the colour emoji", () => {
  const pinButton = tabs.slice(tabs.indexOf('className={`canvas-tab-pin is-pinned'), tabs.indexOf("canvas-tab-cluster-divider"));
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
  assert.match(css, /:is\(\.canvas-tabs-create-menu, \.canvas-tabs-closed-menu\) \{\s*left: 0;\s*right: auto;/);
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

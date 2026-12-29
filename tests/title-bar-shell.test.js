import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { neighborTabId } from "../src/features/workspace/tabNeighbor.js";
import { TITLE_BAR_COLORS, titleBarColor, applyTitleBarColor } from "../src/features/navigation/titleBarColors.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tabs = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

test("neighborTabId steps through the full tab order, including tabs hidden behind +N", () => {
  assert.equal(neighborTabId(tabs, "b", 1), "c");
  assert.equal(neighborTabId(tabs, "b", -1), "a");
  assert.equal(neighborTabId(tabs, "c", 1), "d");
});

test("neighborTabId stops at the ends instead of wrapping", () => {
  assert.equal(neighborTabId(tabs, "a", -1), null);
  assert.equal(neighborTabId(tabs, "d", 1), null);
});

test("neighborTabId is safe with no tabs or an unknown active tab", () => {
  assert.equal(neighborTabId([], "a", 1), null);
  assert.equal(neighborTabId(undefined, "a", 1), null);
  assert.equal(neighborTabId(tabs, "missing", 1), null);
  assert.equal(neighborTabId([{ id: "only" }], "only", 1), null);
});

test("title bar colours: theme-color meta follows the theme", () => {
  assert.equal(titleBarColor(true), TITLE_BAR_COLORS.dark);
  assert.equal(titleBarColor(false), TITLE_BAR_COLORS.light);
  const meta = { value: "", setAttribute(name, v) { assert.equal(name, "content"); this.value = v; } };
  const doc = { querySelector: (sel) => (sel === 'meta[name="theme-color"]' ? meta : null) };
  applyTitleBarColor(true, doc);
  assert.equal(meta.value, TITLE_BAR_COLORS.dark);
  applyTitleBarColor(false, doc);
  assert.equal(meta.value, TITLE_BAR_COLORS.light);
  assert.doesNotThrow(() => applyTitleBarColor(true, null));
});

test("the CSS bar background matches the theme-color constants (no seam beside the browser's buttons)", () => {
  const css = read("src/styles/window-controls-overlay.css");
  assert.ok(css.includes(`--wco-bar-bg: ${TITLE_BAR_COLORS.dark};`), "dark --wco-bar-bg must equal TITLE_BAR_COLORS.dark");
  assert.ok(css.includes(`--wco-bar-bg: ${TITLE_BAR_COLORS.light};`), "light --wco-bar-bg must equal TITLE_BAR_COLORS.light");
});

test("the pieces of the bar are hidden on phones", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const mediaStart = css.indexOf("@media (display-mode: window-controls-overlay)");
  assert.ok(mediaStart > 0, "the overlay rules live in their own media block");
  const outside = css.slice(0, mediaStart);
  for (const cls of [".canvas-tabs-nav", ".desktop-app-workspace-status"]) {
    assert.ok(outside.includes(cls), `${cls} is hidden by default`);
  }
});

test("the shell wires the new controls to the existing handlers", () => {
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /ob-icon[\s\S]*?openCommandPalette\?\.\(\)[\s\S]*?name="search"/, "the search button opens the existing command palette");
  assert.match(header, /view\.zoom-in/, "zoom in and out stay in the View menu");
  assert.match(header, /view\.zoom-out/);
  const tabsSrc = read("src/components/app/CanvasTabs.jsx");
  assert.match(tabsSrc, /neighborTabId\(tabs, activeId, -1\)/);
  assert.match(tabsSrc, /neighborTabId\(tabs, activeId, 1\)/);
  assert.match(tabsSrc, /MAX_VISIBLE_TABS/, "the title bar keeps its three-visible-tab limit");
  assert.match(tabsSrc, /canvas-tabs-collapse/, "the collapse control still exists");
});

test("the title bar's open-tabs switcher is wired in and only exists in Window Controls Overlay mode", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const mediaStart = css.indexOf("@media (display-mode: window-controls-overlay)");
  assert.ok(css.slice(0, mediaStart).includes(".titlebar-nav"), ".titlebar-nav is hidden outside the overlay mode");
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /<TitleBarWorkspaceNav[\s\S]*?onSelect=\{onSelectCanvasTab\}/, "selecting a tab uses the existing handler");
  assert.match(header, /<TitleBarWorkspaceNav[\s\S]*?onReopenClosedTab=\{onReopenClosedTab\}/, "recently closed tabs are reopened with the existing handler");
  const nav = read("src/components/app/TitleBarWorkspaceNav.jsx");
  assert.match(nav, /neighborTabId\(tabs, activeId, -1\)/);
  assert.match(nav, /neighborTabId\(tabs, activeId, 1\)/);
  assert.match(nav, /closeOnEscape\(\(\) => \{\s*setOpen\(false\);/);
  assert.match(nav, /<TabsGlyph \/><span className="tbn-open-word">Tabs<\/span><span className="tbn-open-count">\{tabs\.length\}<\/span><Caret \/>/, "icon, word, count, arrow");
});

test("one bar: the side rail is only for phones, and what it held is in the bar, the menu and Share", () => {
  const header = read("src/components/app/DesktopAppHeader.jsx");
  const rail = header.slice(header.indexOf("{!oneBar && <>"), header.indexOf("</header>"));
  for (const piece of ["desktop-app-rail-toggle", "libraryToggle", "DeveloperModeRailButton", "moreToolsToggle"]) assert.ok(rail.includes(piece), piece);
  for (const piece of ["<ShareMenu", "ob-save", 'command.id === id', "Todo", "Developer Mode", "Keyboard shortcuts", "Guides"]) assert.ok(`${header}${read("src/components/app/ViewBar.jsx")}${read("src/components/app/AppMenu.jsx")}${read("src/components/app/CanvasTabs.jsx")}`.includes(piece), piece);
  for (const piece of ["Collab", "Save to Notion", "Export studio"]) assert.ok(read("src/components/app/ShareMenu.jsx").includes(piece), piece);
});

test("Esc closes the open utility rail from inside it", () => {
  const jsx = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(jsx, /closeOnEscape/);
  assert.match(jsx, /desktop-app-rail-toggle"\)\?\.focus/);
});

test("a browser tab, a plain app window and full screen get the same bar from 768px up", () => {
  const css = read("src/styles/window-controls-overlay.css");
  assert.match(css, /@media \(display-mode: window-controls-overlay\), \(min-width: 768px\) \{/);
  // fallbacks must not clobber the real env() values when the overlay is on
  assert.match(css, /@media \(not \(display-mode: window-controls-overlay\)\) and \(min-width: 768px\) \{\s*:root \{[^}]*--wco-h: 56px/);
});

test("the signed-out \"Sign in\" control is drawn as a visible 28px button, not squeezed to nothing", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const rule = css.match(/\.auth-header-sign-in-icon\.auth-header-sign-in-icon \{[^}]*\}/);
  assert.ok(rule, "a dedicated sign-in rule exists");
  assert.match(rule[0], /width: 28px !important/);
  assert.match(rule[0], /padding: 0 !important/);   // the legacy 0 11px padding is what hid the glyph
  assert.match(rule[0], /border: 1px solid/);
  assert.match(css, /\.auth-header-sign-in-icon svg \{[^}]*width: 16px/);
});

test("the title bar has the browser's Saved Files and zoom buttons, and no logo", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(css, /\.desktop-app-workspace-trigger \{\s*position: fixed;[^}]*display: grid;/, "Saved Files sits beside the menu button");
  assert.match(css, /\.desktop-app-rail-tool:has\(> \.desktop-app-rail-workspace\) \{ display: none !important; \}/, "its copy in the rail is hidden");
  assert.doesNotMatch(header + css, /titlebar-brand|titlebar-divider/);
  const zoom = read("src/components/app/CanvasZoomControl.jsx");
  assert.equal(zoom.match(/<button/g).length, 1, "one zoom button, the same in both");
});

test("the title bar no longer claims a project or location it cannot know", () => {
  assert.doesNotMatch(read("src/components/app/TitleBarWorkspaceNav.jsx"), /tbn-location|tbn-crumb|projectLabel|Personal/);
});

test("Escape closes the Saved Files panel through the shared handler, clearing a search first", () => {
  const panel = read("src/components/app/WorkspaceQuickPopover.jsx");
  assert.match(panel, /closeOnEscape\(\(\) => \{\s*if \(searchActiveRef\.current\) \{ setQuery\(""\); return; \}[^\n]*\n\s*onClose\?\.\(\);/);
});

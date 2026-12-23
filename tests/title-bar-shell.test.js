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

test("the new bar pieces only exist inside Window Controls Overlay mode", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const mediaStart = css.indexOf("@media (display-mode: window-controls-overlay)");
  assert.ok(mediaStart > 0, "the overlay rules live in their own media block");
  const outside = css.slice(0, mediaStart);
  for (const cls of [".desktop-app-titlebar-search", ".canvas-tabs-nav", ".desktop-app-workspace-status"]) {
    assert.ok(outside.includes(cls), `${cls} is hidden by default so browser mode is unchanged`);
  }
});

test("the shell wires the new controls to the existing handlers", () => {
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /desktop-app-titlebar-search[\s\S]*?openCommandPalette\?\.\(\)/, "search pill opens the existing command palette");
  assert.match(header, /view\.zoom-in/, "zoom in and out stay in the View menu");
  assert.match(header, /view\.zoom-out/);
  const tabsSrc = read("src/components/app/CanvasTabs.jsx");
  assert.match(tabsSrc, /neighborTabId\(tabs, activeId, -1\)/);
  assert.match(tabsSrc, /neighborTabId\(tabs, activeId, 1\)/);
  assert.match(tabsSrc, /MAX_VISIBLE_TABS/, "the title bar keeps its three-visible-tab limit");
  assert.match(tabsSrc, /canvas-tabs-collapse/, "the collapse control still exists");
});

test("the title bar's location + \"N Open\" switcher is wired in and only exists in Window Controls Overlay mode", () => {
  const css = read("src/styles/window-controls-overlay.css");
  const mediaStart = css.indexOf("@media (display-mode: window-controls-overlay)");
  assert.ok(css.slice(0, mediaStart).includes(".titlebar-nav"), ".titlebar-nav is hidden outside the overlay mode");
  const header = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /<TitleBarWorkspaceNav[\s\S]*?onSelect=\{onSelectCanvasTab\}/, "selecting a tab uses the existing handler");
  assert.match(header, /<TitleBarWorkspaceNav[\s\S]*?onReopenClosedTab=\{onReopenClosedTab\}/, "recently closed tabs are reopened with the existing handler");
  const nav = read("src/components/app/TitleBarWorkspaceNav.jsx");
  assert.match(nav, /neighborTabId\(tabs, activeId, -1\)/);
  assert.match(nav, /neighborTabId\(tabs, activeId, 1\)/);
  assert.match(nav, /\{tabs\.length\} Open/, "the pill shows how many tabs are open");
});

test("opening the utility rail (the \"⋯\") never reflows the title bar: it drops a panel below instead", () => {
  const css = read("src/styles/window-controls-overlay.css");
  // The account slot is only released when the rail is not docked at all, never because it was opened.
  assert.doesNotMatch(css, /:has\(\.desktop-app-header-reveal-handle\.is-expanded\)\) \{ --wco-rail-w: 0px; \}/);
  assert.match(css, /:has\(\.desktop-app-header-right-rail\.is-hidden:not\(\.is-rail-collapsed\)\) \{ --wco-rail-w: 0px; \}/);
  // Opened, the header becomes the panel just below the bar ...
  const opened = css.match(/\.desktop-app-header-right-rail:has\(\.desktop-app-header-reveal-handle\.is-expanded\) \{[^}]*\}/);
  assert.ok(opened, "an opened-rail rule exists");
  assert.match(opened[0], /top: calc\(var\(--wco-y\) \+ var\(--wco-h\) \+ 6px\) !important/);
  // ... while the "⋯" stays pinned to the bar row.
  const dots = css.match(/is-expanded\) \.desktop-app-header-reveal-handle \{[^}]*\}/);
  assert.ok(dots, "the open toggle keeps its own rule");
  assert.match(dots[0], /position: fixed !important/);
  assert.match(dots[0], /top: calc\(var\(--wco-y\) \+ \(var\(--wco-h\)/);
});

test("Esc closes the open utility rail from inside it", () => {
  const jsx = read("src/components/app/DesktopAppHeader.jsx");
  assert.match(jsx, /closeOnEscape/);
  assert.match(jsx, /desktop-app-rail-toggle"\)\?\.focus/);
});

test("the installed app's default (overlay off, plain standalone window) gets the same title bar", () => {
  const css = read("src/styles/window-controls-overlay.css");
  assert.match(css, /@media \(display-mode: window-controls-overlay\), \(display-mode: standalone\) and \(min-width: 768px\), \(display-mode: fullscreen\) and \(min-width: 768px\) \{/);
  // fallbacks must not clobber the real env() values when the overlay is on
  assert.match(css, /@media \(\(display-mode: standalone\) or \(display-mode: fullscreen\)\) and \(not \(display-mode: window-controls-overlay\)\) and \(min-width: 768px\) \{\s*:root \{[^}]*--wco-h: 48px/);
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

test("where the document lives is one button that opens Saved Files under itself", () => {
  const nav = read("src/components/app/TitleBarWorkspaceNav.jsx");
  assert.match(nav, /className="tbn-location" onClick=\{onOpenWorkspace\}/);
  assert.match(nav, /tbn-location-project">\{projectLabel\}[\s\S]*tbn-location-place">\{locationLabel\}/);
  assert.match(read("src/components/app/DesktopAppHeader.jsx"), /onOpenWorkspace=\{\(event\) => \{ workspaceAnchorRef\.current = event\.currentTarget;/);
});

test("Escape closes the Saved Files panel through the shared handler, clearing a search first", () => {
  const panel = read("src/components/app/WorkspaceQuickPopover.jsx");
  assert.match(panel, /closeOnEscape\(\(\) => \{\s*if \(searchActiveRef\.current\) \{ setQuery\(""\); return; \}[^\n]*\n\s*onClose\?\.\(\);/);
});

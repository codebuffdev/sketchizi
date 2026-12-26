import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const menu = read("../src/features/navigation/useNativeSketchiziMenu.js");
const app = read("../src/App.jsx");
const shellCss = read("../src/styles/header-redesign.css");
const menuCss = read("../src/styles/responsive-menu.css");
const template = menu.slice(menu.indexOf("recentSection.innerHTML = `"), menu.indexOf("customBlock.append(recentSection)"));
const community = menu.slice(menu.indexOf("communitySection.innerHTML = `"), menu.indexOf("communitySection.style"));
const scope = "html body .dropdown-menu.dropdown-menu:has([data-sketchizi-custom-menu-block])";
const rule = (css, selector) => {
  const at = css.indexOf(`${scope} ${selector} {`);
  assert.ok(at >= 0, `expected rule for ${selector}`);
  return css.slice(at, css.indexOf("}", at));
};

test("drawer shell is compact 260px glass with 12px radius and dark/light tokens", () => {
  const shell = shellCss.slice(shellCss.indexOf("Workspace drawer v2"));
  assert.match(shell, /width: 260px !important/);
  assert.match(shell, /max-width: calc\(100vw - 24px\) !important/);
  assert.match(shell, /border-radius: 12px !important/);
  assert.match(shell, /--sk-bg: rgba\(25, 28, 36, 0\.96\)/);
  assert.match(shell, /--sk-shadow: 0 20px 48px rgba\(0, 0, 0, 0\.6\)/);
  assert.match(shell, /--sk-bg: rgba\(255, 255, 255, 0\.96\)/);
  assert.match(shell, /--sk-border: rgba\(15, 23, 42, 0\.1\)/);
  assert.match(shell, /margin: 8px 12px !important/);
  assert.match(shell, /padding: 12px 12px 0;\s*margin-bottom: 8px/);
  assert.match(shell, /--sk-footer-border: rgba\(255, 255, 255, 0\.1\)/);
});

test("workspace renders Canvas across, with Cloud Files and Open File below it, with preserved hooks", () => {
  assert.match(template, /class="sketchizi-native-settings-title">Workspace/);
  assert.match(template, /class="sketchizi-drawer-tag">Sketchizi/);
  for (const hook of ['data-sketchizi-canvas-mode="infinite"', "data-sketchizi-open-dashboard", "data-sketchizi-open-file"]) {
    assert.ok(template.includes(hook), `missing ${hook}`);
  }
  for (const label of ["Canvas", "Cloud Files", "Open File"]) assert.ok(template.includes(`>${label}</span>`), `missing ${label}`);
  assert.match(rule(menuCss, ".sketchizi-ws-tiles"), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[\s\S]*gap: 6px/);
  assert.match(menuCss, /\.sketchizi-ws-tile:first-child \{ grid-column: 1 \/ -1; \}/);
  const tile = rule(menuCss, ".sketchizi-ws-tile");
  assert.match(tile, /padding: 8px 10px/);
  assert.match(tile, /border-radius: 8px !important/);
  assert.match(tile, /font-weight: 500/);
  assert.match(rule(menuCss, ".sketchizi-ws-tile-icon"), /width: 24px;[\s\S]*height: 24px;[\s\S]*border-radius: 6px/);
});

test("workspace tiles are creation actions without an active mode accent", () => {
  assert.match(menu, /sketchizi:workspace-create-tab/);
  assert.match(menu, /setAttr\(tile, "data-active", "false"\)/);
  assert.doesNotMatch(menuCss, /\.sketchizi-ws-tile\[data-active="true"\]/);
  assert.match(menuCss, /outline: 2px solid #059669/);
});

test("Recent files and Local drafts have single-line headers and no boxed clear buttons", () => {
  assert.doesNotMatch(template, /Clear recent files|Delete all local drafts|Local drafts · recently closed/);
  assert.match(template, /sketchizi-sec-title">Recent files</);
  assert.match(template, /sketchizi-sec-title">Local drafts</);
  assert.match(template, /data-clear-recent-files hidden>Clear</);
  assert.match(template, /data-clear-closed-tabs hidden>Delete all</);
  assert.match(rule(menuCss, ".sketchizi-sec-toggle"), /white-space: nowrap/);
  assert.match(rule(menuCss, ".sketchizi-sec-title"), /white-space: nowrap/);
  assert.match(rule(menuCss, ".sketchizi-sec-action:hover"), /rgba\(244, 63, 94, 0\.1\)[\s\S]*#fb7185/);
});

test("clear actions are visible only when a list has items and counts are numeric pills", () => {
  assert.match(menu, /setHidden\(recentMenu\?\.querySelector\("\[data-clear-recent-files\]"\), recentFiles\.length === 0\)/);
  assert.match(menu, /setHidden\(recentMenu\?\.querySelector\("\[data-clear-closed-tabs\]"\), closedTabs\.length === 0\)/);
  assert.match(menu, /setText\(closedCount, closedTabs\.length\)/);
  assert.match(menuCss, /\.sketchizi-sec-count\[data-closed-tabs-count\]\[data-has-items="true"\]/);
});

test("empty lists render one compact inline hint and populated drafts offer one-click Reopen", () => {
  assert.match(menu, /sketchizi-recent-empty sketchizi-empty-hint/);
  const hint = rule(menuCss, ".sketchizi-empty-hint");
  assert.doesNotMatch(hint, /dashed/);
  assert.match(hint, /padding: 6px 8px/);
  assert.match(hint, /color: #94a3b8/);
  assert.match(hint, /font-size: 11px/);
  assert.match(menu, /class="sketchizi-reopen-pill" data-closed-tab-id=/);
  assert.match(menu, /describeClosedContent\(item\)/);
  assert.match(rule(menuCss, ".sketchizi-reopen-pill"), /background: var\(--accent-primary\) !important/);
  assert.match(menu, /sketchizi-row-icon[\s\S]*sketchizi-recent-name[\s\S]*sketchizi-recent-activity/);
});

test("clear handlers read live lists instead of stale closures", () => {
  assert.match(menu, /menuDataRef\.current = \{ recentFiles, closedTabs \}/);
  assert.match(menu, /const count = menuDataRef\.current\.recentFiles\.length/);
  assert.match(menu, /const count = menuDataRef\.current\.closedTabs\.length/);
});

test("community links are compact cards with tinted badges and trailing glyphs", () => {
  assert.match(community, /Drop a Review/);
  assert.match(community, /Connect with Coder/);
  assert.match(community, /data-tone="amber"/);
  assert.match(community, /data-tone="slate"/);
  assert.match(menuCss, /\.sketchizi-card-badge\[data-tone="slate"\].*var\(--sk-icon-bg\)/);
  // Trailing glyphs are now SVG icons (ChevronRight / ArrowUpRight) rather than text characters.
  assert.match(community, /sketchizi-card-trail[^>]*><svg[^>]*><path d="m9 6 6 6-6 6"/);
  assert.match(community, /sketchizi-card-trail[^>]*><svg[^>]*><path d="M7 17 17 7M8 7h9v9"/);
  const card = rule(menuCss, ".sketchizi-community-card");
  assert.match(card, /padding: 6px 10px !important/);
  assert.match(card, /border-radius: 8px !important/);
  assert.match(rule(menuCss, ".sketchizi-community-cards"), /gap: 6px/);
  assert.match(rule(menuCss, ".sketchizi-community-card > .sketchizi-card-badge"), /width: 20px;[\s\S]*height: 20px/);
});

test("empty Recent files and Local drafts start collapsed and auto-expand only when they have items", () => {
  assert.match(template, /data-sec="recent" data-open="false"[\s\S]*aria-expanded="false" aria-controls="sketchizi-recent-files-panel"/);
  assert.match(template, /data-sec="drafts" data-open="false"[\s\S]*aria-expanded="false" aria-controls="sketchizi-closed-tabs-panel"/);
  assert.match(menu, /syncSectionOpen\("recent", recentFiles\.length\)/);
  assert.match(menu, /syncSectionOpen\("drafts", closedTabs\.length\)/);
  assert.match(menu, /const open = count > 0/);
  assert.match(menu, /dataset\.userToggled === "true"/);
  assert.match(rule(menuCss, ".sketchizi-sec-head"), /min-height: 26px/);
  assert.match(rule(menuCss, ".sketchizi-sec-toggle"), /padding: 4px 8px/);
});

test("Reset the canvas is a slim footer under a hairline", () => {
  const footer = menuCss.slice(menuCss.indexOf(`${scope} .dropdown-menu-item[data-sketchizi-util="reset"] {`));
  assert.match(footer, /margin: 6px 12px 0 !important/);
  assert.match(footer, /padding: 8px 8px 4px !important/);
  assert.match(footer, /border-top: 1px solid var\(--sk-footer-border\) !important/);
  assert.doesNotMatch(community, /<hr[^>]*>`?\s*$/);
});

test("native utility rows never truncate labels and show shortcuts as kbd badges", () => {
  const label = rule(menuCss, ".dropdown-menu-item__text");
  assert.match(label, /white-space: nowrap !important/);
  assert.match(label, /flex-shrink: 0/);
  assert.match(label, /text-overflow: clip !important/);
  assert.match(rule(menuCss, ".dropdown-menu-item__icon"), /flex-shrink: 0/);
  const row = rule(menuCss, ".dropdown-menu-item");
  assert.match(row, /padding: 8px 10px !important/);
  assert.match(row, /border-radius: 10px !important/);
  const kbd = rule(menuCss, ".dropdown-menu-item__shortcut kbd");
  assert.match(kbd, /monospace/);
  assert.match(kbd, /font-size: 10px/);
  assert.match(kbd, /padding: 2px 6px/);
  assert.match(kbd, /border-radius: 6px/);
  assert.match(menu, /document\.createElement\("kbd"\)/);
  assert.match(menu, /label: "Reset the canvas"/);
  assert.doesNotMatch(menu, /label: "Export Image"/);
  assert.doesNotMatch(menu, /label: "Find on Canvas"/);
  assert.match(menu, /blockedMenuLabels = new Set/);
});

test("Reset Canvas has a destructive rose tint and the old reset label is still recognised by trim logic", () => {
  assert.match(shellCss, /--sk-rose: #f87171/);
  assert.match(menuCss, /data-sketchizi-util="reset"\][^{]*\{[^}]*color: var\(--sk-rose\) !important/);
  assert.match(menu, /reset \(the \)\?canvas/);
});

test("legacy accessibility, test and file-workflow contracts remain", () => {
  for (const hook of ["data-recent-list", "data-recent-id", "data-remove-recent-file", "data-closed-tabs-list", "data-remove-closed-tab", "data-file-menu-announcement", 'aria-controls="sketchizi-recent-files-panel"', 'aria-controls="sketchizi-closed-tabs-panel"']) {
    assert.ok(menu.includes(hook), `missing ${hook}`);
  }
  assert.match(menu, /aria-expanded="false"/);
  assert.match(menuCss, /prefers-reduced-motion: reduce/);
});
test("native image export and canvas find stay removed while Export Studio owns its shortcut", () => {
  const shortcut = read("../src/features/navigation/exportStudioShortcut.js");
  assert.match(menu, /blockedMenuLabels = new Set/);
  assert.ok(menu.includes('if (key === "f")'));
  assert.ok(!menu.includes('key === "e" && event.shiftKey'));
  assert.ok(shortcut.includes('target.addEventListener("keydown", onKeyDown, true)'));
  assert.match(app, /registerExportStudioShortcut/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatPillShortLabel, formatPillLabel } from "../src/features/canvas/chapterActivity.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const css = read("../src/styles/compact-hud.css");
const app = read("../src/App.jsx");
const header = read("../src/components/app/DesktopAppHeader.jsx");
const startDate = read("../src/components/app/CanvasStartDate.jsx");

/** Body of the first block whose selector/at-rule starts with `selectorStart` (brace-matched, so media queries work). */
function block(source, selectorStart) {
  const index = source.indexOf(selectorStart);
  assert.notEqual(index, -1, `missing: ${selectorStart}`);
  const open = source.indexOf("{", index + selectorStart.length - 1);
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error(`unterminated block: ${selectorStart}`);
}

test("compact HUD is the default: root class, stylesheet order, auto-fade hook", () => {
  assert.match(app, /canvas-first-header sk-compact-hud`/);
  assert.match(app, /useHudAutoFade\(\);/);
  const imports = [...app.matchAll(/^import "\.\/styles\/([\w-]+)\.css"/gm)].map((m) => m[1]);
  assert.ok(imports.indexOf("compact-hud") > imports.indexOf("hud-capsules"));
  assert.ok(imports.indexOf("compact-hud") > imports.indexOf("map-dock"));
  assert.equal(imports.at(-1), "responsive-fluid", "responsive-fluid must stay last");
  assert.equal(imports.at(-2), "phone", "the phone layout, on top of everything it shares with a computer");
  assert.equal(imports.at(-3), "drawing-dock", "the drawing dock and its options bar are laid out in one sheet");
  assert.equal(imports.at(-4), "slim-bar", "the top bar as two groups, on top of the strip of the installed app");
  assert.equal(imports.at(-5), "storage-icon");
  assert.equal(imports.at(-6), "one-bar");
  assert.equal(imports.at(-7), "narrow-hud", "phone overrides sit on top of the compact HUD");
  assert.equal(imports.at(-8), "compact-hud");
});

test("laptop tokens: 10px edge, 34px pills, 12.5px type, 6px gaps", () => {
  const laptop = block(css, "@media (max-width: 1536px), (max-height: 900px) {");
  assert.match(laptop, /--ch-edge:\s*10px/);
  assert.match(laptop, /--ch-pill-h:\s*34px/);
  assert.match(laptop, /--ch-pill-font:\s*12\.5px/);
  assert.match(laptop, /--ch-pill-gap:\s*6px/);
});

test("large external displays keep slightly roomier spacing", () => {
  const base = block(css, ".app.canvas-first-header.sk-compact-hud {");
  const edge = Number(base.match(/--ch-edge:\s*(\d+)px/)[1]);
  const pill = Number(base.match(/--ch-pill-h:\s*(\d+)px/)[1]);
  assert.ok(edge > 10 && edge < 16, "roomier than laptop but below the old 16-20px");
  assert.ok(pill > 30);
});

test("right rail: 36px dock in the top-right corner, 28px buttons, 2px gap", () => {
  const base = block(css, ".app.canvas-first-header.sk-compact-hud {");
  assert.match(base, /--ch-rail-w:\s*36px/);
  assert.match(base, /--ch-rail-btn:\s*28px/);
  assert.match(base, /--ch-rail-gap:\s*2px/);
  const rail = block(css, ".app.canvas-first-header.sk-compact-hud .desktop-app-header.desktop-app-header-right-rail {");
  assert.match(rail, /top:\s*var\(--header-top\)\s*!important/, "same Y as the pill row");
  assert.match(css, /right:\s*var\(--header-rail-right\)\s*!important/);
});

test("the sliders/preferences button is gone and the pill row sits left of the dock", () => {
  assert.doesNotMatch(header, /desktop-app-settings-wrap|desktop-app-settings-toggle|Show utility rail/);
  const row = block(css, ".app.canvas-first-header.sk-compact-hud .desktop-app-top-controls {");
  assert.match(row, /right:\s*calc\(var\(--header-rail-right\) \+ var\(--ch-rail-w\) \+ var\(--ch-cluster-gap\)\)/);
  // The remaining pills are still rendered by the header, in order.
  // (The Saved Files button moved into the right-side rail; see floating-segmented-header.test.js.)
  const order = ["<CanvasZoomControl", "desktop-app-global-ai-control"];
  let at = header.indexOf("desktop-app-top-controls\"");
  for (const marker of order) {
    const next = header.indexOf(marker, at);
    assert.ok(next > at, `${marker} out of order`);
    at = next;
  }
});

test("rail flyouts open below the pill row, to the left of the dock", () => {
  const fly = block(css, ".sketchizi-more-tools-menu, .auth-account-menu, .collaboration-header-status\n  ) {");
  assert.match(fly, /top:\s*calc\(var\(--header-top\) \+ var\(--ch-pill-h\)/);
  assert.match(fly, /right:\s*calc\(var\(--header-rail-right\) \+ var\(--ch-rail-w\)/);
  assert.match(fly, /left:\s*auto/);
});

test("rail collapses to avatar + toggle and expands via the header", () => {
  assert.match(css, /\.desktop-app-header-right-rail\.is-rail-collapsed :is\(/);
  assert.match(css, /\.desktop-app-rail-toggle/);
  assert.match(header, /className=\{`desktop-app-rail-toggle/);
  assert.match(header, /aria-expanded=\{headerVisible\}/);
  assert.match(header, /is-rail-collapsed/);
  // Collapsed rail is not aria-hidden on desktop (avatar + toggle stay reachable).
  assert.match(header, /aria-hidden=\{!headerVisible && !railDesktop\}/);
  // Hover expands for mouse pointers only.
  assert.match(header, /event\.pointerType === "mouse"/);
  // Pinned / open-popover utilities survive collapse.
  assert.match(css, /:not\(\.desktop-app-header-pin-button\.is-active\)/);
  assert.match(css, /:not\(:has\(\[aria-expanded="true"\]\)\)/);
});

test("bottom-right pills hug the shared edge", () => {
  const dock = block(css, ".app.canvas-first-header.sk-compact-hud .sk-hud-dock {");
  assert.match(dock, /right:\s*calc\(var\(--ch-edge\)/);
  assert.match(dock, /bottom:\s*calc\(var\(--ch-edge\)/);
  const pills = block(css, ".app.canvas-first-header.sk-compact-hud .sk-map-pill,\n  .app.canvas-first-header.sk-compact-hud .sk-zen-pill {");
  assert.match(pills, /height:\s*var\(--ch-pill-h\)/);
});

test("below 1280px the Edited pill condenses to icon + short badge", () => {
  const narrow = block(css, "@media (max-width: 1279px) {");
  assert.match(narrow, /canvas-start-date-full\s*\{\s*display:\s*none/);
  assert.match(narrow, /canvas-start-date-short\s*\{\s*display:\s*inline/);
  assert.match(startDate, /canvas-start-date-full/);
  assert.match(startDate, /canvas-start-date-short/);
  // Full timestamp stays in the tooltip + accessible name.
  assert.match(startDate, /`\$\{pillLabel\} · \$\{pillTitle\}`/);
  assert.match(startDate, /aria-label=\{`\$\{pillLabel\}\. \$\{pillTitle\}`\}/);
});

test("short badge formatting", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  const iso = (ms) => new Date(now - ms).toISOString();
  const history = [{ id: "s1", summary: "Added 2 elements" }];
  assert.equal(formatPillLabel(iso(9e6), iso(6 * 60000), now, history), "Edited 6m ago");
  assert.equal(formatPillShortLabel(iso(9e6), iso(6 * 60000), now, history), "6m");
  assert.equal(formatPillShortLabel(iso(9e6), iso(3 * 3600000), now, history), "3h");
  assert.equal(formatPillShortLabel(iso(9e8), iso(2 * 86400000), now, history), "2d");
  assert.equal(formatPillShortLabel(iso(9e6), iso(1000), now, history), "now");
  assert.equal(formatPillShortLabel(null, null, now, []), "\u2014");
});

test("auto-fade CSS: 8% opacity, no pointer events, 150ms, restored by removing the attribute", () => {
  assert.match(css, /--ch-fade-opacity:\s*0\.08/);
  assert.match(css, /--ch-fade-ms:\s*150ms/);
  const fade = block(css, 'html[data-hud-drawing="true"] body .app.canvas-first-header.sk-compact-hud.sk-compact-hud:not(.is-zen-mode):not(.startup-chooser-active) :is(');
  assert.match(fade, /opacity:\s*var\(--ch-fade-opacity\)\s*!important/);
  assert.match(fade, /pointer-events:\s*none\s*!important/);
  for (const cluster of [
    "desktop-app-menu-trigger-floating", "desktop-app-canvas-tabs-topbar", "desktop-app-top-controls",
    "desktop-app-header-right-rail", "sketchizi-tool-sidebar", "sketchizi-tool-options-dock", "sk-hud-dock",
  ]) {
    assert.match(css.slice(css.indexOf('html[data-hud-drawing="true"]')), new RegExp(cluster), cluster);
  }
  assert.match(css, /transition:\s*opacity var\(--ch-fade-ms\) ease/);
});

test("the \"...\" toggle stays in the dock's flex column (never detached or overlapping)", () => {
  const toggle = block(css, ".app.canvas-first-header.sk-compact-hud .desktop-app-header-right-rail .desktop-app-rail-toggle {");
  for (const rule of [
    /position:\s*static\s*!important/,
    /inset:\s*auto\s*!important/,
    /transform:\s*none\s*!important/,
    /width:\s*var\(--ch-rail-btn\)\s*!important/,
    /height:\s*var\(--ch-rail-btn\)\s*!important/,
    /padding:\s*0\s*!important/,
    /border:\s*0\s*!important/,
    /background:\s*transparent\s*!important/,
    /box-shadow:\s*none\s*!important/,
  ]) assert.match(toggle, rule, `toggle must override the legacy reveal-handle rule: ${rule}`);
  assert.doesNotMatch(toggle, /position:\s*(absolute|fixed)/);
  assert.match(header, /desktop-app-rail-divider/);
  assert.match(css, /\.is-rail-collapsed \.desktop-app-rail-divider\s*\{\s*display:\s*none/);
});

test("only the \"...\" toggle expands the rail on hover; the avatar and dock do not", () => {
  assert.doesNotMatch(header, /onPointerEnter=\{handleRailPointerEnter\}/);
  assert.match(header, /onPointerEnter=\{handleToggleHoverEnter\}/);
  assert.match(header, /onPointerOver=\{handleRailPointerOver\}/);
  assert.match(header, /closest\?\.\("\.auth-control-root"\)/);
  assert.match(css, /--ch-cluster-gap:\s*8px/);
});

test("collapsed rail items leave no border/padding sliver under the \"...\" toggle", () => {
  const i = css.indexOf(".is-rail-collapsed :is(");
  const collapsed = css.slice(i, css.indexOf("}", i));
  assert.match(collapsed, /border-top-width:\s*0\s*!important/);
  assert.match(collapsed, /border-bottom-width:\s*0\s*!important/);
  assert.match(collapsed, /padding-top:\s*0\s*!important/);
});

test("collapsed dock is not slid sideways by the legacy .is-hidden translate", () => {
  const rail = block(css, ".app.canvas-first-header.sk-compact-hud .desktop-app-header.desktop-app-header-right-rail {");
  assert.match(rail, /translate:\s*none\s*!important/);
});

test("timestamp and history belong to the active tab, not the top-right row", () => {
  const rowStart = header.indexOf('desktop-app-top-controls"');
  assert.ok(rowStart > 0);
  assert.doesNotMatch(header.slice(rowStart), /<CanvasStartDate/);
  assert.match(header, /activeHistory=\{[^}]*<CanvasStartDate variant="tab"/);
  const tabs = read("../src/components/app/CanvasTabs.jsx");
  assert.match(tabs, /activeId === tab\.id && !tab\.isTodoTab && activeHistory/);
  assert.match(startDate, /openerRef\.current = togglePopover;/);
  assert.match(startDate, /createPortal\(popover, appRoot\)/);
  // The row is in the tab menu at every width, phones included.
  assert.match(header, /<VersionHistoryRow \{\.\.\.historyProps\}/);
});

test("website: the toggle sits under the avatar; only phones lay the pair flat", () => {
  const row = css.slice(0, css.indexOf("flex-direction: row !important"));
  assert.match(row.slice(row.lastIndexOf("@media")), /^@media \(max-width: 767\.98px\) and \(not \(display-mode: window-controls-overlay\)\)/);
});

test("the rail has no second Saved Files button; phones, without the one beside the menu, keep it", () => {
  assert.match(css, /\.desktop-app-rail-tool:has\(> \.desktop-app-rail-workspace\) \{ display: none !important; \}/);
  assert.match(read("../src/styles/narrow-hud.css"), /:has\(> \.desktop-app-rail-workspace\) \{ display: flex !important; \}/);
});

test("one AI button on every tab: in the top row between zoom and the account, also on phones", () => {
  const row = header.indexOf('className="desktop-app-top-controls"');
  const ai = header.indexOf("desktop-app-ai-trigger", row);
  assert.match(read("../src/components/app/phone/PhoneBar.jsx"), /AI Assistant/);
  assert.ok(row > 0 && header.indexOf("<CanvasZoomControl", row) < ai && ai < header.indexOf('className="desktop-app-global-ai-control"', row));
  assert.doesNotMatch(header, /desktop-app-rail-ai/);
  assert.doesNotMatch(read("../src/components/app/ZenHud.jsx"), /sk-ai-pill/);
  assert.match(read("../src/styles/narrow-hud.css"), /\.desktop-app-ai-trigger\.desktop-app-ai-trigger \{\s*position: fixed !important;\s*top: var\(--header-top\)/);
  assert.match(read("../src/styles/window-controls-overlay.css"), /> :not\(\.desktop-app-ai-trigger\)\) \{ display: none !important; \}/, "small installed windows keep it");
});

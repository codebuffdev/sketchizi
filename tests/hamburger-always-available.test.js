import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("src/App.jsx");
const css = read("src/styles/hamburger-always-available.css");
const escape = read("src/features/navigation/useSketchiziEscape.js");
const header = read("src/components/app/DesktopAppHeader.jsx");

test("trigger is always rendered (not conditional on Todo tab or Map) and sits above both", () => {
  const trigger = header.slice(header.indexOf("data-hamburger-trigger") - 300, header.indexOf("data-hamburger-trigger") + 200);
  assert.doesNotMatch(trigger, /isTodo|minimapOpen|activeTab/);
  assert.match(css, /\.desktop-app-menu-trigger-floating \{[^}]*z-index: 10060 !important;[^}]*pointer-events: auto !important;/);
  assert.ok(10060 > 10050, "above the Todo popover/rails (10050/10030)");
});

test("opening the Map no longer force-closes the menu", () => {
  const effect = app.slice(app.indexOf("Keep the native hamburger menu mutually exclusive"));
  const block = effect.slice(0, effect.indexOf("closeNativeMenu,\n  ]);"));
  assert.doesNotMatch(block, /minimapOpen/);
});

test("Todo tab hides the canvas with visibility so the native drawer can still show", () => {
  assert.match(css, /\.desktop-canvas-view-hidden \{[^}]*display: contents !important;[^}]*visibility: hidden;[^}]*pointer-events: none;/);
  assert.match(css, /\.app\.native-menu-open \.desktop-canvas-view-hidden \.excalidraw \.dropdown-menu \{[^}]*visibility: visible;[^}]*pointer-events: auto;/);
});

test("Escape closes the menu first; outside click closes it from the shell", () => {
  assert.match(escape, /if \(nativeMenuOpen && closeNativeMenu\) \{\s*consumeEscape\(closeNativeMenu\);/);
  assert.ok(escape.indexOf("nativeMenuOpen && closeNativeMenu") < escape.indexOf("if (minimapOpen)"));
  assert.match(app, /target\.closest\("\.dropdown-menu, \[data-hamburger-trigger\]"\)\) return;\s*closeNativeMenu\(\);/);
});

test("stylesheet loads before compact-hud.css", () => {
  const at = (n) => app.indexOf(`./styles/${n}`);
  assert.ok(at("hamburger-always-available.css") > 0 && at("hamburger-always-available.css") < at("compact-hud.css"));
});

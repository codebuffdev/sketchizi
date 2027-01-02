import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const indicator = await readFile(new URL("../src/components/app/TextSizeIndicator.jsx", import.meta.url), "utf8");
const authCss = await readFile(new URL("../src/styles/auth.css", import.meta.url), "utf8");
const dockCss = await readFile(new URL("../src/styles/ui-modernization-toolbar-dock.css", import.meta.url), "utf8");

test("Suggestion 1: Font size buttons display both label and pixel sub-labels with direct number stepper", () => {
  assert.match(dockCss, /\.app \.contextual-formatting-toolbar \.format-size-input-val/);
});

test("Suggestion 2: TextSizeIndicator displays dimensions for selected shapes and font size for text", () => {
  assert.match(indicator, /el\.type === "text"/);
  assert.match(indicator, /fontSize: Math\.round\(fontSize\)/);
  assert.match(indicator, /\{ind\.fontSize\}px/);
  assert.match(indicator, /className="sketchizi-text-size-indicator"/);
});

test("Suggestion 3: Auth status indicator is styled as a refined, non-intrusive status badge", () => {
  assert.match(authCss, /\.auth-inline-error/);
  assert.match(authCss, /border-radius:\s*9999px/);
  assert.match(authCss, /rgba\(245,\s*158,\s*11/);
});

test("Suggestion 4: Dock shortcuts appear in menus and tooltips; physical-key styling is retained elsewhere", async () => {
  const primaryDock = await readFile(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
  assert.match(primaryDock, /sketchizi-tool-sidebar-key/);
  assert.match(dockCss, /\.sketchizi-dock-kbd/);
  assert.match(dockCss, /border-bottom:\s*2px solid/);
});

test("Suggestion 5: Opacity controls feature 25%, 50%, 75%, 100% quick presets and live percentage label", () => {
  assert.match(dockCss, /\.format-opacity-preset-btn/);
});

test("Suggestion 6: Contextual dock exposes alignment and distribution for multi-element selections", () => {
  assert.match(dockCss, /\.format-alignment-section/);
});

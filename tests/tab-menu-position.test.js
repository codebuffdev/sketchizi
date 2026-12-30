import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const tabs = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");

test("the tab options menu opens under its own tab and stays inside the window", () => {
  const place = tabs.slice(tabs.indexOf("const menu = activeMenuOpen ? activeMenuRef.current"), tabs.indexOf("}, [activeMenuOpen, activeId, tabs]);"));
  assert.match(place, /querySelector\("\.canvas-tab-item\.is-active"\)/);
  assert.match(place, /tab\.getBoundingClientRect\(\)\.left, window\.innerWidth - menu\.offsetWidth - margin/);
  assert.match(place, /addEventListener\("resize", place\)/);
  assert.match(place, /addEventListener\("scroll", place, true\)/);
});

test("Escape closes the tab options menu instead of being taken by the drawing dock", () => {
  assert.match(tabs, /registerEscape\(\(\) => \{ setActiveMenuOpen\(false\); rootRef\.current\?\.querySelector\("\.ob-save"\)\?\.focus\(\); \}\)/);
});

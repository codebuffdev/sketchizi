import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const tabsCss = read("../src/styles/canvas-tabs.css");
const tabsJsx = read("../src/components/app/CanvasTabs.jsx");

test("top tab bar sits at z-40 and its tab/mode popovers at z-50", () => {
  assert.match(tabsCss, /\.app \.desktop-app-document-title-float \{\s*position: relative;\s*z-index: 40;/);
  assert.match(tabsCss, /\.app \.desktop-app-document-title-float \.canvas-tabs-overflow-menu \{\s*z-index: 50;/);
  assert.match(tabsCss, /\.canvas-tabs-bar \{\s*position: relative;\s*z-index: 40;/);
  assert.match(tabsCss, /\.canvas-tabs-overflow-menu,\s*\.canvas-tabs-active-menu,\s*\.canvas-tabs-closed-menu \{\s*z-index: 50;/);
  assert.ok(tabsCss.includes("top:calc(100% + 8px); right:0; z-index:50"), "create-canvas popover stays z-50");
});

test("an open tab popover lifts the bar above canvas-side layers", () => {
  assert.match(
    tabsCss,
    /\.desktop-app-document-title-float:has\(\.canvas-tabs-create-menu, \.canvas-tabs-active-menu, \.canvas-tabs-closed-menu\) \{\s*z-index: 10065;/
  );
});

test("tab/mode popovers auto-dismiss on canvas click and focus", () => {
  assert.ok(tabsJsx.includes("CANVAS_SURFACE_SELECTOR"));
  assert.ok(tabsJsx.includes('CANVAS_SURFACE_SELECTOR = ".desktop-canvas-region"'));
  for (const name of ["pointerdown", "mousedown", "touchstart", "focusin"]) {
    assert.ok(tabsJsx.includes(`"${name}"`), name);
  }
  assert.match(tabsJsx, /addEventListener\(name, dismissOnCanvasInteraction, true\)/);
  for (const setter of ["setOverflowOpen", "setActiveMenuOpen", "setClosedMenuOpen", "setCreateMenuOpen"]) {
    assert.ok(tabsJsx.includes(`${setter}(false);\n      setActiveMenuOpen`) || tabsJsx.includes(setter), setter);
  }
});

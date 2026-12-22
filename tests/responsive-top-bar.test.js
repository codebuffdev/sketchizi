import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placeContextualDock, DOCK_RAISED_LEFT, DOCK_SIDE_CLEARANCE } from "../src/components/app/contextualDockPlacement.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("the style bar stays bottom centre while it clears both corner groups", () => {
  const at = placeContextualDock({ canvasWidth: 1440, bottom: 900, contentWidth: 860, dockHeight: 46 });
  assert.deepEqual(at, { raised: false, maxWidth: 1424, left: 290, top: 838 });
});

test("on narrow screens the style bar moves up a row, beside the open tool palette, and never leaves the screen", () => {
  for (const canvasWidth of [320, 360, 390, 480, 640, 768, 844, 1024]) {
    const at = placeContextualDock({ canvasWidth, bottom: 780, contentWidth: 860, dockHeight: 46 });
    assert.equal(at.raised, true);
    const width = Math.min(860, at.maxWidth);
    assert.ok(at.left >= DOCK_RAISED_LEFT, `${canvasWidth}: left ${at.left}`);
    assert.ok(at.left + width <= canvasWidth - 8, `${canvasWidth}: right edge`);
    assert.ok(at.top + 46 <= 780 - 60, "above the bottom row");
  }
  assert.equal(placeContextualDock({ canvasWidth: 860 + DOCK_SIDE_CLEARANCE * 2, bottom: 780, contentWidth: 860, dockHeight: 46 }).raised, false);
});

test("the closed icon library does not switch the drawing tools off on phones", () => {
  const css = read("../src/styles/responsive-fluid.css");
  assert.doesNotMatch(css, /:has\(\.library-panel/, "the library stays mounted while closed");
  assert.match(css, /:has\(\.mobile-resource-open \.library-panel, \.properties-panel, \.ai-ask-panel\) \.sketchizi-tool-sidebar \{ opacity: 0; pointer-events: none; \}/);
});

test("the account / AI rail exists at every width", () => {
  const header = read("../src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /const railDesktop = true;/);
  for (const file of ["compact-hud", "right-header-rail", "canvas-top-controls", "canvas-first-header", "header-redesign"]) {
    assert.doesNotMatch(read(`../src/styles/${file}.css`), /@media \(min-width: (521|1025)px\) \{/, file);
  }
});

test("Pages chapter controls are only hidden behind an open AI panel", () => {
  assert.match(read("../src/styles/ai-ask.css"), /\.app\.ai-ask-open:has\(\.canvas-pages-mask\) \.canvas-pages-navigation \{ visibility: hidden/);
});

test("the menu is drawn above canvas overlays while it is open", () => {
  assert.match(read("../src/styles/hamburger-always-available.css"), /\.app\.native-menu-open \.excalidraw \.layer-ui__wrapper \{ z-index: 10055; \}/);
});

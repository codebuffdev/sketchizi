import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_FRAME_SIZE, FRAME_EDIT_HEIGHT_FACTOR, FRAME_FALLBACK_TOOLBAR_BOTTOM, FRAME_GAP, getEditInsets, getFrameViewport } from "../src/features/frames/frameModel.js";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("a new storyboard's frame starts below the frame bar when the canvas begins at the window's top edge", () => {
  for (const [width, height, offsetTop] of [[2000, 1009, 0], [1600, 807, 0], [1280, 720, 0], [1400, 760, 40]]) {
    const canvasHeight = height - offsetTop;
    const insets = getEditInsets({ windowHeight: height, offsetTop, canvasHeight });
    const view = getFrameViewport({ x: 0, y: 0, ...DEFAULT_FRAME_SIZE }, { width, height: canvasHeight }, { maxZoom: 2, neighbourGap: FRAME_GAP, ...insets, heightFactor: FRAME_EDIT_HEIGHT_FACTOR });
    const top = view.scrollY * view.zoom + offsetTop;
    assert.ok(top >= FRAME_FALLBACK_TOOLBAR_BOTTOM, `${width}x${height}: frame top ${top}`);
    assert.ok(top + DEFAULT_FRAME_SIZE.height * view.zoom <= height, "frame bottom stays on screen");
  }
  // A canvas at offset 0 is a real position, never "unknown".
  assert.match(read("features/frames/frameElements.js"), /Number\(viewport\.offsetTop\) \|\| 0/);
});

test("opening another tab from Pages keeps that tab's own pan and zoom", () => {
  const pages = read("features/pages/CanvasPages.jsx");
  assert.match(pages, /const pagesShown = mode === 'pages' && workspaceMode === 'pages';/);
  assert.match(pages, /if \(!pagesShown \|\| !activePageRef\.current \|\| !api\)/);
  assert.match(pages, /\.\.\.\(syncTabType \? previousViewportRef\.current \|\| \{\} : \{\}\)/);
});

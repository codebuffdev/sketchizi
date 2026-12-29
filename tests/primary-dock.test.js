import test from "node:test";
import { DOCK_SLOTS, ALL_CHILDREN } from "../src/components/app/primaryDockModel.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dock = readFileSync(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
const canvas = readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");
const sidebarCss = readFileSync(new URL("../src/styles/drawing-dock.css", import.meta.url), "utf8");

test("primary dock renders the 12-slot tool set with Bucket Fill and Todo List", () => {
  assert.equal(DOCK_SLOTS.length, 12);
  const ids = ALL_CHILDREN.map((child) => child.id);
  for (const id of ["select", "lasso", "hand", "rectangle", "rounded-rectangle", "ellipse", "diamond", "triangle", "hexagon", "cylinder", "funnel", "arrow", "double-arrow", "curved-arrow", "elbow-arrow", "dashed-arrow", "line", "pen", "highlighter", "text", "sticky-note", "image", "frame", "eraser", "laser", "bucketfill", "dashed-line", "dotted-line", "smart-line", "markdown-box"]) {
    assert.ok(ids.includes(id), "missing sidebar tool: " + id);
  }
  for (const removed of ["ai-assist", "embed", "library"]) assert.ok(!ids.includes(removed));
  assert.match(dock, /tool: child\.tool/);
  assert.ok(ids.includes("bucketfill"));
  assert.match(dock, /child\.action === "todo"/);
  assert.match(canvas, /onOpenTodoTab=\{onOpenTodoTab\}/);
  assert.match(dock, /sketchizi-tool-sidebar/);
  assert.match(dock, /setActiveTool/);
  assert.doesNotMatch(dock, /sketchizi-radial-wheel|Move tool wheel|setPointerCapture|tuckedOffset/);
});

test("the tools stand along the left edge, anchored bottom-left, and scroll when the window is short", () => {
  const rail = sidebarCss.match(/\n\.sketchizi-tool-sidebar \{([^}]*)\}/)?.[1] || "";
  assert.match(rail, /position: fixed/);
  assert.match(rail, /left: calc\(var\(--ch-edge, 14px\) \+ var\(--safe-left, 0px\)\)/);
  assert.match(rail, /bottom: calc\(var\(--ch-edge, 14px\) \+ var\(--safe-bottom, 0px\)\)/);
  assert.match(rail, /--dd-max: calc\(100dvh/);
  assert.match(rail, /max-height: var\(--dd-max\)/);
  assert.match(sidebarCss, /\.sketchizi-tool-sidebar\.is-expanded \.sketchizi-tool-sidebar-list \{[^}]*overflow: hidden auto/);
  assert.match(sidebarCss, /\.sketchizi-tool-sidebar-button\.is-active/);
});

test("sidebar hides while the hamburger menu is open to prevent overlap", () => {
  const mount = canvas.match(/<PrimaryDock[\s\S]*?\/>/)?.[0] || "";
  assert.match(mount, /rootRef=\{canvasRootRef\}/);
  assert.match(mount, /apiRef=\{apiRef\}/);
  assert.match(mount, /nativeMenuOpen=\{nativeMenuOpen\}/);
  assert.match(dock, /nativeMenuOpen \? " is-menu-open" : ""/);
  assert.match(dock, /aria-hidden=\{nativeMenuOpen\}/);
  assert.match(sidebarCss, /\.sketchizi-tool-sidebar\.is-menu-open/);
  assert.match(sidebarCss, /pointer-events: none/);
});

test("the dock starts open and only the user hides it: no hover, timer or tool choice folds it", () => {
  assert.match(dock, /useState\(!initialPrefs\.folded\)/);
  assert.equal(dock.match(/setExpanded\(/g).length, 1, "toggleExpanded is the only thing that folds or opens the dock");
  assert.doesNotMatch(dock, /onMouseEnter|onMouseLeave|COLLAPSE_GRACE_MS|scheduleCollapse/);
  assert.doesNotMatch(dock, /sketchizi-tool-sidebar-expand/, "no button of its own takes room in the dock");
  assert.match(dock, /event\.key !== "\\\\"/, "the backslash shortcut still toggles it");
});

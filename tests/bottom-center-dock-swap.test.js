import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PRIMARY_BAR_ITEMS, STYLE_CAPABLE_TYPES, dockSignature, isStyleCapableContext, resolveDockView,
} from "../src/components/app/dockViewModel.js";
import { findChild } from "../src/components/app/primaryDockModel.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const primary = read("../src/components/app/PrimaryDock.jsx");
const options = read("../src/components/app/ToolOptionsDock.jsx");
const canvas = read("../src/components/app/SketchiziCanvas.jsx");
const css = read("../src/styles/bottom-center-dock.css");
const styles = read("../src/styles.css");

test("primary bar order: Select, Hand | Shape Arrow Draw Text | Image | Eraser Frame", () => {
  const layout = PRIMARY_BAR_ITEMS.map((i) => (i.kind === "divider" ? "|" : i.label)).join(" ");
  assert.equal(layout, "Select Hand | Shape Arrow Draw Text | Image | Eraser Frame");
  for (const item of PRIMARY_BAR_ITEMS.filter((i) => i.kind === "tool")) assert.ok(findChild(item.child), `unknown child ${item.child}`);
});

test("swap rule: creation tools and style-capable selections open Extended; Select/Hand/none stay Primary", () => {
  for (const tool of ["rectangle", "arrow", "freedraw", "text", "frame"]) assert.equal(resolveDockView({ activeTool: tool }), "extended", tool);
  for (const tool of ["selection", "hand", "eraser", "image", "laser"]) assert.equal(resolveDockView({ activeTool: tool }), "primary", tool);
  assert.equal(resolveDockView({ activeTool: "selection", selectedTypes: ["rectangle"] }), "extended");
  assert.equal(resolveDockView({ activeTool: "selection", selectedTypes: ["arrow"] }), "extended");
  assert.equal(resolveDockView({ activeTool: "selection", selectedTypes: ["frame"] }), "extended");
  assert.equal(resolveDockView({ activeTool: "selection", selectedTypes: ["image"] }), "primary");
  assert.equal(resolveDockView({ activeTool: "selection", editingText: true }), "extended");
  assert.equal(resolveDockView({ activeTool: "freedraw", customTool: "highlighter" }), "extended");
  assert.ok(STYLE_CAPABLE_TYPES.includes("frame"));
});

test("dismissal lasts only for the exact context it was made in", () => {
  const ctx = { activeTool: "selection", selectedTypes: ["rectangle"], selectionKey: "a" };
  const dismissed = dockSignature(ctx);
  assert.equal(resolveDockView(ctx, dismissed), "primary");
  assert.equal(resolveDockView({ ...ctx, selectionKey: "b" }, dismissed), "extended", "new selection re-arms Extended");
  assert.equal(resolveDockView({ ...ctx, activeTool: "arrow" }, dismissed), "extended", "new tool re-arms Extended");
  assert.equal(isStyleCapableContext({}), false);
});

test("only one dock can render: each component gates on dockView", () => {
  assert.match(primary, /if \(dockView === "extended"\) return null;/);
  assert.match(options, /dockView === "extended" && \(isSelection/);
  assert.match(canvas, /dockView=\{dockView\}/);
  assert.match(canvas, /onReturnToPrimary=\{returnToPrimary\}/);
});

test("shortcut + custom-tool listeners stay mounted while the primary bar is hidden", () => {
  assert.ok(primary.indexOf("installShortcutListener(window, handler)") < primary.indexOf('if (dockView === "extended") return null;'));
});

test("left-edge vertical rail is gone", () => {
  for (const gone of ["sketchizi-tool-sidebar-list", "sketchizi-tool-sidebar-child-rail", "COLLAPSE_GRACE_MS", "aria-orientation=\"vertical\" aria-label=\"All"]) {
    assert.ok(!primary.includes(gone), `${gone} should be removed`);
  }
  assert.match(primary, /aria-orientation="horizontal"/);
});

test("Extended dock has the pinned return chip and Frame support", () => {
  assert.match(options, /className="sk-tool-return-chip"/);
  assert.ok(options.indexOf("sk-tool-return-chip") < options.indexOf('label={isText ? "Text color"'), "chip is first (far left)");
  assert.match(options, /const isFrame = type === "frame"/);
  assert.match(options, /isLaser \|\| isFrame/);
});

test("both docks share one bottom-center slot and shell; CSS is imported", () => {
  assert.match(styles, /@import "\.\/styles\/bottom-center-dock\.css";/);
  assert.match(css, /left: 50% !important/);
  assert.match(css, /translateX\(-50%\)/);
  assert.match(css, /bottom: calc\(12px/);
  assert.match(css, /border-radius: 16px !important/);
  assert.match(css, /height: 36px/);
  assert.match(css, /\.sk-primary-dock-label \{ display: none; \}[\s\S]*min-width: 1024px/);
  assert.match(css, /\.sk-primary-dock-kbd \{ display: inline; \}/);
  assert.match(css, /overflow-x: auto/);
});

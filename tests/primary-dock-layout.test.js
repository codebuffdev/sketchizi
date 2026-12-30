import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ALL_CHILDREN } from "../src/components/app/primaryDockModel.js";

const component = await readFile(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../src/styles/drawing-dock.css", import.meta.url), "utf8");

test("on a phone the tools are one row along the bottom, and their menus open above the options row", () => {
  assert.match(styles, /\.sketchizi-tool-sidebar\.is-row \{[^}]*bottom: calc\(8px \+ var\(--safe-bottom, 0px\)\)/);
  assert.match(styles, /\.is-row\.is-expanded \.sketchizi-tool-sidebar-list \{ flex-direction: row/);
  assert.match(styles, /\.is-row \.sketchizi-tool-sidebar-child-rail \{\s*left: 0; right: 0; bottom: calc\(100% \+ 8px\)/);
  assert.match(styles, /:has\(\.sketchizi-tool-options-dock\.is-open\.is-compact\) \.sketchizi-tool-sidebar\.is-row \.sketchizi-tool-sidebar-child-rail \{ bottom: calc\(100% \+ 78px\)/);
  assert.match(component, /const showAll = expanded \|\| isRow;/, "the phone row is never folded away");
});

test("primary dock keeps the active tool visible while collapsed", () => {
  assert.match(component, /sketchizi-tool-sidebar-active/);
  assert.match(component, /Active tool: \$\{pillChild\.label\}/);
  assert.match(component, /inert=\{inertAttr\(!showAll\)\}/);
  assert.doesNotMatch(component, /inert=\{(inertAttr\()?showAll\)?\}/);
});

test("primary dock preserves native, custom and image tool activation; Todo/Bucket/Draw-to-Shape left the dock", async () => {
  const tools = new Set(ALL_CHILDREN.map((child) => child.tool).filter(Boolean));
  for (const tool of ["selection", "lasso", "hand", "rectangle", "ellipse", "diamond", "arrow", "line", "freedraw", "text", "image", "frame", "eraser", "laser", "bucketfill"]) {
    assert.ok(tools.has(tool), `missing ${tool} tool`);
  }
  assert.match(component, /sketchizi:activate-tool/);
  assert.match(component, /toolbar-image/);
  // Todo List is a workspace action, not a tool: it is in the menu and under +, and on a phone it is the Tasks page.
  assert.ok(!ALL_CHILDREN.some((child) => child.id === "todo"));
  assert.match(await readFile(new URL("../src/components/app/phone/PhoneHome.jsx", import.meta.url), "utf8"), /"tasks", "Tasks"/);
});

test("primary dock exposes keyboard hints only for supported, non-colliding shortcuts", () => {
  const hinted = ALL_CHILDREN.filter((child) => child.keyHint).map((child) => child.keyHint).sort();
  assert.deepEqual(hinted, ["A", "B", "C", "D", "E", "H", "I", "K", "L", "N", "O", "R", "T", "V"]);
  // Keys bound by app-level handlers (useSketchiziPreferences.js) are never advertised.
  for (const colliding of ["G", "P", "M", "F"]) assert.ok(!hinted.includes(colliding));
  assert.match(component, /tooltipLabel/);
});

test("folding and unfolding hands the keyboard focus on", () => {
  assert.match(component, /requestAnimationFrame\(\(\) => firstSlotButtonRef\.current\?\.focus\(\)\)/);
  assert.match(component, /className="sketchizi-tool-sidebar-active"[\s\S]*?aria-expanded=\{showAll\}/);
});

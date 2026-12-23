import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
const tabs = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");
const panelCss = readFileSync(new URL("../src/styles/canvas-tabs-graphite.css", import.meta.url), "utf8");


test("the tab menu's cloud row saves, retries or opens the conflict choice, and says what needs attention", () => {
  const row = header.slice(header.indexOf("const cloudRow = {"), header.indexOf("const historyProps"));
  assert.match(header, /const cloudNeedsChoice = isCloudDocument && dbSyncView\.action === "resolve";/);
  assert.match(row, /"Resolve conflict…" : isCustomPostgres \? "Save to Postgres" : "Save to cloud"/);
  assert.match(row, /if \(cloudNeedsChoice\) window\.dispatchEvent\(new CustomEvent\("sketchizi:show-cloud-conflict"\)\);\s*else onSaveToCloud\?\.\(\);/);
  assert.match(row, /disabled: isCloudDocument \? dbSyncView\.disabled/);
  assert.match(row, /dbSyncView\.key === "saved" \? "Saved" : dbSyncView\.label/);
  assert.match(header, /disabled=\{cloudRow\.disabled\}/);
  assert.doesNotMatch(header, /canvas-tab-local-chip/);
});

test("the menu offers cloud save on every tab type", () => {
  const section = header.slice(header.indexOf('aria-label="Save and sync"'), header.indexOf('aria-label="Download and export"'));
  assert.match(section, /cloudRow\.run\(\)/);
  assert.doesNotMatch(section, /isTodoTab|notionLive/);
});

test("the options dropdown sits inline in the tab", () => {
  const inline = tabs.indexOf('className="canvas-tab-inline-tools"');
  const trigger = tabs.indexOf("canvas-tab-menu-trigger", inline);
  assert.ok(inline > 0 && inline < trigger && trigger < tabs.indexOf('className="canvas-tab-close"'));
});

test("options panel opens under the tab bar from its left edge", () => {
  const panel = panelCss.slice(panelCss.indexOf("> .canvas-tabs-active-menu {") - 200);
  assert.match(panel, /> \.canvas-tabs-active-menu \{[^}]*top: calc\(100% \+ 8px\);[^}]*left: 0;[^}]*transform: none;/s);
});

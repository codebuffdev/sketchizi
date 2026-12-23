import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
const tabs = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");
const panelCss = readFileSync(new URL("../src/styles/canvas-tabs-graphite.css", import.meta.url), "utf8");
const stableCss = readFileSync(new URL("../src/styles/canvas-tab-stable.css", import.meta.url), "utf8");

test("a local tab shows a one-click cloud save (icon only), no Local chip", () => {
  assert.match(header, /const activeTabStorageAction = !quickSaveSupported \|\| isCloudDocument \? null/);
  assert.match(header, /className="canvas-tab-cloud-save"/);
  assert.match(header, /aria-label=\{isCustomPostgres \? "Save to Postgres" : "Save to Saved Files"\}/);
  assert.doesNotMatch(header, /canvas-tab-local-chip/);
  assert.match(header, /activeStorageAction=\{activeTabStorageAction\}/);
});

test("every tab type gets it except Notion-backed tabs and the Todo tab", () => {
  assert.match(header, /const quickSaveSupported = !activeWorkspaceTab\?\.isTodoTab && !activeWorkspaceTab\?\.notionLive;/);
});

test("the options dropdown sits inline in the tab; cloud save is first in the strip under it", () => {
  const inline = tabs.indexOf('className="canvas-tab-inline-tools"');
  const trigger = tabs.indexOf("canvas-tab-menu-trigger", inline);
  const strip = tabs.indexOf('<div className="canvas-tab-actions">');
  const save = tabs.indexOf("{activeStorageAction}", strip);
  const next = tabs.indexOf("activeQuickSaveAction}", strip);
  assert.ok(inline > 0 && inline < trigger && trigger < strip && strip < save && save < next);
});

test("options panel opens under the tab bar from its left edge, and the hover strip stays closed while it is open", () => {
  const panel = panelCss.slice(panelCss.indexOf("> .canvas-tabs-active-menu {") - 200);
  assert.match(panel, /> \.canvas-tabs-active-menu \{[^}]*top: calc\(100% \+ 8px\);[^}]*left: 0;[^}]*transform: none;/s);
  assert.match(stableCss, /:has\(> \.canvas-tab-inline-tools > \.canvas-tab-menu-trigger\.is-open\) > \.canvas-tab-actions \{[^}]*visibility: hidden;/s);
});

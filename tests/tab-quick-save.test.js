import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
const tabs = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");
const panelCss = readFileSync(new URL("../src/styles/one-bar.css", import.meta.url), "utf8");


test("the tab menu's cloud row saves, retries or opens the conflict choice, and says what needs attention", () => {
  const row = header.slice(header.indexOf("const cloudRow = {"), header.indexOf("const historyProps"));
  assert.match(header, /const cloudNeedsChoice = isCloudDocument && dbSyncView\.action === "resolve";/);
  assert.match(header, /"Resolve conflict…" : isCustomPostgres \? "Your database" : "Sketchizi cloud"/);
  assert.match(row, /if \(cloudNeedsChoice\) window\.dispatchEvent\(new CustomEvent\("sketchizi:show-cloud-conflict"\)\);\s*else onSaveToCloud\?\.\(\);/);
  assert.match(row, /disabled: isCloudDocument \? dbSyncView\.disabled/);
  assert.match(row, /dbSyncView\.key === "saved" \? "Saved" : dbSyncView\.label/);
  assert.match(header, /disabled: cloudRow\.disabled, run: cloudRow\.run/);
  assert.doesNotMatch(header, /canvas-tab-local-chip/);
});

test("the menu offers cloud save on every tab type", () => {
  const section = header.slice(header.indexOf('{ id: "cloud"', header.indexOf("const savePlaces")), header.indexOf('{ id: "file"', header.indexOf("const savePlaces")));
  assert.match(section, /run: cloudRow\.run/);
  assert.doesNotMatch(section, /isTodoTab|notionLive/);
});

test("the open tab says whether it is saved and opens the one menu, before its ×", () => {
  const arrow = tabs.indexOf("className={`ob-save is-${activeMenu.tone}");
  assert.ok(arrow > 0 && arrow < tabs.indexOf('className="canvas-tab-close"'));
  assert.match(tabs, /aria-label=\{`\$\{activeMenu\.state\}\. Canvas options`\} title=\{`\$\{activeMenu\.state\}\. Save, rename and more`\}/, "the state is in words too, not only a colour");
  assert.match(header, /const saveTone = saveNote\[1\] === "bad" \? "bad" : offline \? "off" : saveNote\[1\] === "ok" \? "ok" : /, "a draft is saved too, so it is green");
  assert.match(header, /const storagePlace = tasksInCloud \|\| isCloudDocument \? \(isCustomPostgres \? "database" : "cloud"\) : [^;]*\? "files" : "browser";/);
  assert.match(header, /const saveIcon = saveTone === "bad" \? "alert" : storagePlace;/);
  assert.ok(panelCss.includes(".ob-save.is-ok .ob-save-sign { color: var(--ob-ok); }") && panelCss.includes(".ob-save:is(.is-wait, .is-off) .ob-save-sign { color: var(--ob-mark); }"));
});

test("the save text on the right is gone; only being offline is said there", () => {
  assert.doesNotMatch(header, /name=\{`save/);
  assert.match(header, /\{offline && saveTone !== "bad" && <span className="ob-offline" role="status">/);
});

test("the panel opens under the bar", () => {
  assert.match(panelCss, /\.ob-panel\.ob-save-panel \{ position: fixed; z-index: 10070; top: calc\(var\(--page-top\) \+ 6px\); \}/);
});

test("the button beside the menu shows where the open tab is kept; the tab only says it where that button has no room", () => {
  assert.match(header, /<StorageIcon tabId=\{activeCanvasId\} place=\{storagePlace\} mark=\{storageMark\}/);
  assert.doesNotMatch(header, /desktop-app-workspace-trigger-dot/);
  assert.ok(panelCss.includes("@media (min-width: 768px) { .ob-save-sign { display: none; } }"));
});

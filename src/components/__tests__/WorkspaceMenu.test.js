import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(resolve(here, "../../App.jsx"), "utf8");
const menu = readFileSync(resolve(here, "../../features/navigation/useNativeSketchiziMenu.js"), "utf8");
const tabs = readFileSync(resolve(here, "../../hooks/useWorkspaceTabs.js"), "utf8");
const styles = readFileSync(resolve(here, "../../styles/responsive-menu.css"), "utf8");

test("Canvas action appends and activates a fresh canvas tab", () => {
  assert.match(menu, /data-sketchizi-canvas-mode/);
  assert.match(menu, /sketchizi:workspace-create-tab/);
  assert.match(app, /createWorkspaceTab[\s\S]*?createCanvasTab\(\);/);
  assert.match(tabs, /const nextTabs = \[\.\.\.currentTabs, nextTab\]/);
  assert.match(tabs, /persistCanvasTabs\(nextTabs\);[\s\S]*?switchCanvasTab\(id\)/);
  assert.match(tabs, /elements: \[\], appState:/);
});

test("Cloud Files keeps the existing Saved Files navigation flow", () => {
  assert.match(menu, /data-sketchizi-open-dashboard/);
  assert.match(menu, /bind\(recentMenu\?\.querySelector\("\[data-sketchizi-open-dashboard\]"\), "bound", openDashboard\)/);
  assert.doesNotMatch(menu, /sketchizi:workspace-open-cloud-file/);
});

test("Open File picks the file first, and only then opens a tab for it", () => {
  assert.match(menu, /sketchizi:workspace-open-local-file/);
  assert.match(app, /openLocalFileInNewTab = \(\) => \{[\s\S]{0,160}?if \(apiRef\.current\) \{ fileActionsRef\.current\.openDrawingFromDisk\?\.\(\{ newTab: true \}\); return; \}/);
  assert.match(app, /openLocalFileInNewTab[\s\S]*?createCanvasTab\(\{ gridSetup: false \}\)[\s\S]*?Promise\.resolve\(fileActionsRef\.current\.openDrawingFromDisk\?\.\(\)\)/);
  assert.ok(app.includes(String.raw`openedName.replace(/\.(sketchizi|excalidraw|json)$/i, "")`));
});

test("workspace tiles no longer expose an active purple mode state", () => {
  assert.match(menu, /setAttr\(tile, "data-active", "false"\)/);
  assert.match(menu, /data-tone="slate"/);
  assert.doesNotMatch(styles, /\.sketchizi-ws-tile\[data-active="true"\]/);
  assert.match(styles, /outline: 2px solid #059669/);
});

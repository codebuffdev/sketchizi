import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(resolve(here, "../../App.jsx"), "utf8");
const menu = readFileSync(resolve(here, "../../features/navigation/useNativeSketchiziMenu.js"), "utf8");
const tabs = readFileSync(resolve(here, "../../hooks/useWorkspaceTabs.js"), "utf8");

test("A new canvas appends and activates a fresh canvas tab", () => {
  assert.match(tabs, /const nextTabs = \[\.\.\.currentTabs, nextTab\]/);
  assert.match(tabs, /persistCanvasTabs\(nextTabs\);[\s\S]*?switchCanvasTab\(id\)/);
  assert.match(tabs, /elements: \[\], appState:/);
});

test("Cloud Files keeps the existing Saved Files navigation flow", () => {
  assert.match(app, /options\?\.type === "open-saved"\) \{ openDashboard\(\)/);
  assert.doesNotMatch(menu, /sketchizi:workspace-open-cloud-file/);
});

test("Open File picks the file first, and only then opens a tab for it", () => {
  assert.match(app, /options\?\.type === "open-local"\) \{ window\.dispatchEvent\(new CustomEvent\("sketchizi:workspace-open-local-file"/);
  assert.match(app, /openLocalFileInNewTab = async \(\) => \{[\s\S]{0,160}?if \(apiRef\.current\) \{ fileActionsRef\.current\.openDrawingFromDisk\?\.\(\{ newTab: true \}\); return; \}/);
  assert.match(app, /openLocalFileInNewTab[\s\S]*?await fileActionsRef\.current\.pickDrawingFromDisk\?\.\(\);\s*if \(!picked\) return;[\s\S]*?createCanvasTab\(\{ gridSetup: false \}\)[\s\S]*?Promise\.resolve\(fileActionsRef\.current\.openDrawingFromDisk\?\.\(\{ picked \}\)\)/);
  assert.ok(app.includes(String.raw`openedName.replace(/\.(sketchizi|excalidraw|json)$/i, "")`));
});

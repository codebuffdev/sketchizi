import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const menu = readFileSync(new URL("../src/features/navigation/useNativeSketchiziMenu.js", import.meta.url), "utf8");
const menuTemplate = menu.slice(menu.indexOf("recentSection.innerHTML = `"), menu.indexOf("customBlock.append(recentSection)"));
const styles = readFileSync(new URL("../src/styles/responsive-menu.css", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

test("the menu does not repeat what the tabs offer", () => {
  assert.doesNotMatch(menuTemplate, /aria-label="Current folder"/);
  assert.doesNotMatch(menuTemplate, /Recent folders|data-recent-folder-list|data-clear-recent-folders/);
  // New tabs, cloud files and files on disk belong to the + menu of the tabs.
  assert.doesNotMatch(menuTemplate, /ws-tile|data-sketchizi-canvas-mode|data-sketchizi-open-(file|dashboard)/);
  assert.match(menuTemplate, /class="sketchizi-file-menu-group sketchizi-file-menu-recents" aria-label="Recent items"/);
  assert.match(menuTemplate, /aria-controls="sketchizi-recent-files-panel"/);
});

test("duplicate native Open file menu item is removed", () => {
  assert.match(menu, /The \+ menu of the tabs already provides Open file/);
  assert.match(menu, /if \(item && item !== menu\) item\.remove\(\)/);
  assert.doesNotMatch(menu, /sketchizi-native-open-file-icon/);
});

test("file menu preserves new-file and recent-file workflows after removing folder browsing", () => {
  for (const selector of [
    "data-sketchizi-new-file", "data-recent-id", "data-clear-recent-files",
  ]) assert.ok(menu.includes(selector), `expected existing workflow selector ${selector}`);
});

test("file menu has keyboard focus, disabled-state, theme, and reduced-motion polish", () => {
  assert.match(styles, /\.sketchizi-file-menu-actions/);
  assert.match(styles, /:focus-visible/);
  assert.match(styles, /button:disabled/);
  assert.match(styles, /data-sketchizi-theme="dark"/);
  assert.match(styles, /data-sketchizi-theme="light"/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test("phase 25 menu tests are included in the UI modernization suite", () => {
  assert.match(packageJson.scripts["test:ui-modernization"], /tests\/ui-modernization-file-menu-hierarchy\.test\.js/);
});


test("hamburger catalog stays within the viewport and exposes a scrollbar", () => {
  assert.ok(styles.includes("max-height: calc(100vh - 24px) !important"));
  assert.ok(styles.includes("max-height: calc(100dvh - 24px) !important"));
  assert.match(styles, /overflow-y: auto !important/);
  assert.match(styles, /scrollbar-width: auto !important/);
  assert.match(styles, /::-webkit-scrollbar/);
});

test("the + menu offers Open file, and the menu has community action icons", () => {
  const strip = readFileSync(new URL("../src/components/app/CanvasTabs.jsx", import.meta.url), "utf8");
  assert.match(strip, /\["open-local", "This computer"/);
  assert.doesNotMatch(menuTemplate, /data-sketchizi-new-file><span aria-hidden="true">▤<\/span>/);
  assert.match(menu, /sketchizi-review-icon/);
  assert.match(menu, /sketchizi-git-icon/);
});

test("only the exact native Save to button is removed from the hamburger", () => {
  assert.ok(menu.includes("const saveToLabel = exactLeaves.find"));
  assert.ok(menu.includes('/^save to\\.\\.\\.$/i'));
  assert.ok(menu.includes("closest(\"button, a, [role='menuitem']\")"));
  assert.ok(menu.includes('itemLabel === "save to..."'));
  assert.ok(menu.includes("Never remove a containing group"));
  assert.ok(menu.includes("data-sketchizi-custom-menu-block"));
  assert.ok(menu.includes("data-sketchizi-review-link"));
  assert.ok(menu.includes("data-sketchizi-coder-link"));
  assert.ok(menu.includes('key === "s"'));
});

test("workspace and review sections are injected into the visible hamburger menu", () => {
  assert.match(menu, /const hasNativeMenuAction = \(container\)/);
  assert.match(menu, /blockedMenuLabels = new Set/);
  assert.match(menu, /label === "reset the canvas"/);
  assert.match(menu, /blockedMenuLabels = new Set/);
  assert.match(menu, /label === "reset the canvas"/);
  assert.match(menu, /label === "reset the canvas"/);
  assert.match(menu, /\.find\(hasNativeMenuAction\)/);
  assert.match(menu, /customBlock\.append\(recentSection\)/);
  assert.match(menu, /customBlock\.append\(communitySection\)/);
});

test("Save to removal targets only its own action row", () => {
  assert.match(menu, /const saveToLabel = exactLeaves\.find/);
  assert.match(menu, /saveToLabel\.closest\("button, a, \[role='menuitem'\]"\)/);
  assert.match(menu, /itemLabel === "save to\.\.\."/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { elementsVersionKey } from "../src/features/canvas/elementsVersionKey.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("the scene key changes with any element edit, add or remove, and not otherwise", () => {
  const a = [{ id: "a", version: 3 }, { id: "b", version: 7 }];
  assert.equal(elementsVersionKey(a), elementsVersionKey([...a]));
  assert.notEqual(elementsVersionKey(a), elementsVersionKey([{ id: "a", version: 4 }, a[1]]));
  assert.notEqual(elementsVersionKey(a), elementsVersionKey([...a, { id: "c", version: 1 }]));
  assert.notEqual(elementsVersionKey(a), elementsVersionKey([a[0]]));
});

test("pan / zoom / hover skip the whole-scene passes in the scene hook", () => {
  const hook = read("src/features/canvas/useExcalidrawScene.js");
  assert.match(hook, /const elementsUnchanged = !remoteUpdate && sceneKey === lastSceneKeyRef\.current;/);
  assert.match(hook, /const skipRelationshipSync = remoteUpdate \|\| intermediateFreeDraw \|\| elementsUnchanged;/);
  assert.match(hook, /if \(!elementsUnchanged\) scheduleArchitectureSceneChange\(effectiveElements\);/);
  assert.match(hook, /canEdit && !remoteUpdate && !elementsUnchanged \? stripLegacyTextRuns/);
  assert.match(hook, /const legacyDot = !elementsUnchanged && effectiveElements\.some/);
});

test("overlays that change every frame are marked as canvas churn (no popover clamp / menu scan)", () => {
  assert.match(read("src/components/app/CanvasScrollbars.jsx"), /data-canvas-churn=""/);
  assert.match(read("src/components/app/TextSizeIndicator.jsx"), /className="sketchizi-text-size-layer" aria-hidden="true" data-canvas-churn=""/);
  assert.match(read("src/components/app/ShapeMeasurements.jsx"), /className="sk-shape-measurements" aria-hidden="true" data-canvas-churn=""/);
});

test("the tabs manifest saves in idle time and pagehide still treats that as unsaved", () => {
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /canvasTabsIdleSaveRef\.current = window\.requestIdleCallback\(save, \{ timeout: 1500 \}\);/);
  // Not only when a timer is due: a write that has started may not finish either. The backup itself skips stored tabs.
  assert.match(tabs, /canvasTabsRef\.current = latest;\s*saveCanvasTabsPagehideBackup\(latest\);[^\n]*\s*saveCanvasTabs\(latest\)/);
  assert.match(tabs, /window\.cancelIdleCallback\?\.\(canvasTabsIdleSaveRef\.current\);\s*canvasTabsIdleSaveRef\.current = null;\s*\}/);
});

test("alignment guides test only what is on or near screen", () => {
  assert.match(read("src/components/app/AlignmentGuides.jsx"), /const elements = elementsNearViewport\(api\.getSceneElements\?\.\(\) \|\| \[\], appState, selectedIds\);/);
});

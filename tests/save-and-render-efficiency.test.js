import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EDIT_SAVE_DELAY_MS, GESTURE_SAVE_MAX_WAIT_MS, VIEW_SAVE_DELAY_MS, isViewOnlyChange, planTabSave, shouldWaitForGesture, snapshotContent,
} from "../src/features/workspace/tabSavePolicy.js";
import { createSceneFingerprinter, sceneFingerprint } from "../src/features/workspace/cloudSaveGuard.js";
import { cacheSceneFiles } from "../src/features/workspace/cloudDocument.js";
import { getCachedFileSync } from "../src/features/workspace/binaryFileCache.js";
import { computePaddedScrollBounds, computeScrollState } from "../src/features/canvas/scrollbarModel.js";
import { isShapeCreationActive } from "../src/features/canvas/transformGesture.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const metadata = {};
const extensions = {};
const snapshot = (over = {}) => ({
  elements: [{ id: "a", version: 1 }, { id: "b", version: 4 }],
  appState: { scrollX: 0, scrollY: 0, zoom: { value: 1 }, viewBackgroundColor: "#fff" },
  files: {}, metadata, extensions, format: "excalidraw", file: null, fileSceneSignature: null, fileDirty: false,
  cloudDetached: false, cloudSession: { active: true, revision: 3 }, cloudSaveState: { state: "saved" },
  cloudDocumentName: "Plan", toolStylePresets: { pen: { width: 2 } }, systemDesign: { active: false }, ...over,
});
const viewOnly = (next, tab = ["t1", "t1"], dirty = [false, false]) =>
  isViewOnlyChange(snapshotContent(tab[0], snapshot(), dirty[0]), snapshotContent(tab[1], next, dirty[1]));

test("only pan and zoom count as a camera change", () => {
  assert.equal(viewOnly(snapshot({ appState: { scrollX: 90, scrollY: -4, zoom: { value: 2 }, viewBackgroundColor: "#fff" } })), true);
  assert.equal(isViewOnlyChange(null, snapshotContent("t1", snapshot(), false)), false, "the first change always saves promptly");
});

test("everything else a tab stores is an edit", () => {
  const edits = {
    "edited element": { elements: [{ id: "a", version: 2 }, { id: "b", version: 4 }] },
    "removed element": { elements: [{ id: "a", version: 5 }] },
    background: { appState: { ...snapshot().appState, viewBackgroundColor: "#000" } },
    image: { files: { f1: {} } },
    metadata: { metadata: { title: "x" } },
    extensions: { extensions: { x: 1 } },
    file: { file: { name: "a.excalidraw" } },
    "file signature": { fileSceneSignature: "s" },
    "file dirty": { fileDirty: true },
    detached: { cloudDetached: true },
    revision: { cloudSession: { active: true, revision: 4 } },
    "cloud state": { cloudSaveState: { state: "pending" } },
    name: { cloudDocumentName: "Other" },
    "tool style": { toolStylePresets: { pen: { width: 3 } } },
    "system design": { systemDesign: { active: true } },
  };
  for (const [name, change] of Object.entries(edits)) assert.equal(viewOnly(snapshot(change)), false, name);
  assert.equal(viewOnly(snapshot(), ["t1", "t2"]), false, "another tab");
  assert.equal(viewOnly(snapshot(), undefined, [false, true]), false, "dirty flag");
});

test("every field a tab snapshot stores is compared, or is derived from one that is", () => {
  const tabs = read("src/hooks/useWorkspaceTabs.js");
  const start = tabs.indexOf("return {", tabs.indexOf("const captureCanvasTabSnapshot"));
  const body = tabs.slice(start, tabs.indexOf("\n    };", start));
  const fields = [...body.matchAll(/^ {6}(\w+)[:,]/gm)].map((match) => match[1]);
  assert.ok(fields.length > 12);
  const policy = read("src/features/workspace/tabSavePolicy.js");
  // Chapters are cut from the elements and the camera.
  const derived = ["chapters", "activeChapterId"];
  for (const field of fields) if (!derived.includes(field)) assert.match(policy, new RegExp(`snapshot\\.${field}\\b`), field);
});

test("moving the camera never postpones or replaces the save of an edit", () => {
  assert.equal(planTabSave({ viewOnly: false, savePending: false }), "soon");
  assert.equal(planTabSave({ viewOnly: false, savePending: true, pendingKind: "view" }), "soon", "an edit overtakes a camera save");
  assert.equal(planTabSave({ viewOnly: true, savePending: true, pendingKind: "edit" }), "keep");
  assert.equal(planTabSave({ viewOnly: true, savePending: true, pendingKind: "view" }), "later");
  assert.equal(planTabSave({ viewOnly: true, savePending: false, pendingKind: "edit" }), "later");
  assert.ok(EDIT_SAVE_DELAY_MS <= 450 && VIEW_SAVE_DELAY_MS <= 3000);
});

test("a held pointer delays a save for a bounded time only", () => {
  assert.equal(shouldWaitForGesture({ gestureActive: true, unsavedSince: 1000, now: 1500 }), true);
  assert.equal(shouldWaitForGesture({ gestureActive: true, unsavedSince: 1000, now: 1000 + GESTURE_SAVE_MAX_WAIT_MS }), false);
  assert.equal(shouldWaitForGesture({ gestureActive: false, unsavedSince: 1000, now: 1001 }), false);
});

test("the remembered scene fingerprint always equals a fresh one", () => {
  const fingerprint = createSceneFingerprinter();
  const elements = [{ id: "a", version: 1, versionNonce: 5 }, { id: "b", version: 1, versionNonce: 6 }];
  const check = (list, files) => assert.equal(fingerprint(list, files), sceneFingerprint(list, files));
  check(elements, {});
  check(elements, {});
  elements[0].version += 1; elements[0].versionNonce = 99; // Excalidraw edits in place
  check(elements, {});
  elements[1].version += 1; elements[1].isDeleted = true;
  check(elements, {});
  check(elements, { f1: {} });
  check([{ id: "c", version: 2, versionNonce: 1 }, { id: "d", version: 2, versionNonce: 2 }], { f1: {} });
  check([], {});
});

test("images are cached when they are added, not when the delayed cloud save runs", () => {
  const file = { id: "img-now", dataURL: "data:image/png;base64,AA", mimeType: "image/png" };
  cacheSceneFiles([{ id: "i", type: "image", fileId: "img-now" }, { id: "x", isDeleted: true, fileId: "img-gone" }], { "img-now": file, "img-gone": { ...file, id: "img-gone" } });
  assert.equal(getCachedFileSync("img-now")?.dataURL, file.dataURL);
  assert.equal(getCachedFileSync("img-gone"), null);
  const hook = read("src/hooks/useDocumentPersistence.js");
  assert.ok(hook.indexOf("cacheSceneFiles(elements, guardFiles)") < hook.indexOf("document = buildDocument()"));
});

test("scroll bounds follow in-place edits, deletions and new scenes", () => {
  const appState = { scrollX: 0, scrollY: 0, zoom: { value: 1 } };
  const bounds = (elements) => computeScrollState({ elements, appState, width: 800, height: 600 }).bounds;
  const elements = [{ id: "a", version: 1, x: 0, y: 0, width: 100, height: 100 }, { id: "b", version: 1, x: 900, y: 0, width: 100, height: 100 }];
  assert.deepEqual(bounds(elements), computePaddedScrollBounds(elements));
  elements[1].x = 5000; elements[1].version += 1;
  assert.deepEqual(bounds(elements), computePaddedScrollBounds(elements));
  elements[1].isDeleted = true; elements[1].version += 1;
  assert.deepEqual(bounds(elements), computePaddedScrollBounds(elements));
  assert.equal(bounds([]), null);
});

test("pulling out a shape is a gesture; freehand, text and idle are not", () => {
  for (const type of ["rectangle", "ellipse", "diamond", "arrow", "line", "frame"]) assert.equal(isShapeCreationActive({ newElement: { type }, cursorButton: "down" }), true, type);
  const line = { type: "line" };
  assert.equal(isShapeCreationActive({ newElement: line, cursorButton: "up" }), false, "between the clicks of a multi-point line");
  assert.equal(isShapeCreationActive({ newElement: line, multiElement: line, cursorButton: "down" }), false);
  for (const state of [null, {}, { newElement: null }, { newElement: { type: "freedraw" }, cursorButton: "down" }, { newElement: { type: "text" }, cursorButton: "down" }]) assert.equal(isShapeCreationActive(state), false);
});

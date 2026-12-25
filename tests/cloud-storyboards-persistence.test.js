import test from "node:test";
import assert from "node:assert/strict";
import { createCloudDocument } from "../src/features/workspace/cloudDocument.js";
import { sceneFingerprint } from "../src/features/workspace/cloudSaveGuard.js";
import { hasCloudSceneChange } from "../src/features/workspace/cloudSavePolicy.js";
import { normalizeCloudDiagramResponse } from "../src/features/workspace/cloudDiagramPayload.js";
import {
  CLOUD_TAB_MODE_KEY, isStoryboardTab, resolveCloudTabMode, tabPatchForMode, withTabModeExtension,
} from "../src/features/workspace/cloudTabMode.js";

const frame = (id, order, extra = {}) => ({
  id, type: "frame", name: `Frame ${order}`, x: (order - 1) * 1360, y: 0, width: 960, height: 560,
  version: 1, versionNonce: order, isDeleted: false, customData: { frameOrder: order }, ...extra,
});
const rect = (id, frameId) => ({ id, type: "rectangle", x: 10, y: 10, width: 50, height: 30, frameId, version: 2, versionNonce: 9, isDeleted: false });
const api = { getFiles: () => ({}) };
const elements = [frame("f1", 1), frame("f2", 2, { name: "Intro" }), rect("r1", "f1")];

test("a storyboards tab is detected under every accepted spelling", () => {
  assert.equal(isStoryboardTab({ type: "frames" }), true);
  assert.equal(isStoryboardTab({ mode: "frames" }), true);
  assert.equal(isStoryboardTab({ type: "storyboards" }), true);
  assert.equal(isStoryboardTab({ type: "canvas", mode: "infinity" }), false);
  assert.equal(isStoryboardTab(null), false);
});

test("cloud save keeps frames, names, geometry and frameId binding, and records the mode", () => {
  const doc = createCloudDocument({ api, elements, appState: {}, tab: { type: "frames", mode: "frames" } });
  assert.deepEqual(doc.elements.map((e) => e.id), ["f1", "f2", "r1"]);
  const intro = doc.elements.find((e) => e.id === "f2");
  assert.equal(intro.type, "frame");
  assert.equal(intro.name, "Intro");
  assert.deepEqual([intro.x, intro.y, intro.width, intro.height], [1360, 0, 960, 560]);
  assert.equal(doc.elements.find((e) => e.id === "r1").frameId, "f1");
  assert.equal(doc.extensions[CLOUD_TAB_MODE_KEY].tabMode, "frames");
});

test("non-storyboard tabs gain no extension keys and stale markers are cleared", () => {
  const plain = createCloudDocument({ api, elements, appState: {}, tab: { type: "canvas", mode: "infinity" } });
  assert.deepEqual(plain.extensions, {});
  const cleared = withTabModeExtension({ [CLOUD_TAB_MODE_KEY]: { tabMode: "frames" }, keep: 1 }, { type: "canvas" });
  assert.deepEqual(cleared, { keep: 1 });
});

test("a System Design file remembers what it is, and opens with its studio", async () => {
  const saved = createCloudDocument({ api, elements: [rect("r2", null)], appState: {}, tab: { type: "system-design", mode: "system-design" } });
  assert.equal(resolveCloudTabMode(saved), "system-design");
  assert.deepEqual(tabPatchForMode("system-design", saved), { type: "system-design", mode: "system-design" });
  assert.deepEqual(withTabModeExtension(saved.extensions, { type: "canvas", mode: "infinity" }), {});
  const source = await (await import("node:fs/promises")).readFile(new URL("../src/hooks/useDocumentPersistence.js", import.meta.url), "utf8");
  assert.match(source, /systemDesignWorkspace\?\.restoreTabState\?\.\(targetTabId, loadedSnapshot\.systemDesign\)/);
});

test("the Dashboard can create every kind of file a tab can be", async () => {
  const read = async (path) => (await import("node:fs/promises")).readFile(new URL(path, import.meta.url), "utf8");
  const kinds = [...(await read("../src/components/app/CanvasTabs.jsx")).matchAll(/\{ mode: "[a-z-]+", type: "([a-z-]+)", title:/g)].map((match) => match[1]);
  const source = await read("../src/features/workspace/newFileDocument.js");
  const { FILE_KIND_LABELS, NEW_FILE_LABELS } = await import("../src/features/workspace/filePreview.js");
  assert.deepEqual(kinds, Object.keys(NEW_FILE_LABELS));
  assert.equal(FILE_KIND_LABELS.frames, "Storyboard", "the old ones keep their name");
  assert.match(source, /"canvas", "pages", SYSTEM_DESIGN_TAB_MODE, NETWORK_TAB_MODE, THINKING_TAB_MODE, MARKDOWN_TAB_MODE/);
});

test("the marker survives a JSON round trip and restores the tab mode on load", () => {
  const saved = createCloudDocument({ api, elements, appState: {}, tab: { type: "frames" } });
  const wire = JSON.parse(JSON.stringify({ id: "d1", name: "Board", document: saved, revision: 3 }));
  const { document } = normalizeCloudDiagramResponse(wire, "d1");
  assert.equal(resolveCloudTabMode(document), "frames");
  assert.deepEqual(tabPatchForMode(resolveCloudTabMode(document)), { type: "frames", mode: "frames" });
});

test("boards saved before the marker existed are recognised by their frameOrder frames", () => {
  assert.equal(resolveCloudTabMode({ elements, extensions: {} }), "frames");
  assert.equal(resolveCloudTabMode({ elements: [frame("p", 1, { customData: { sketchiziPage: true, frameOrder: 1 } })] }), "");
  assert.equal(resolveCloudTabMode({ elements: [frame("g", 1, { isDeleted: true })] }), "");
  assert.equal(resolveCloudTabMode({ elements: [rect("r", null)] }), "");
  assert.deepEqual(tabPatchForMode(""), {});
});

test("a canvas with numbered frames stays a canvas when it is opened again", () => {
  const numbered = [frame("f1", 1, { updated: Date.UTC(2026, 11, 25, 12) }), rect("r1", "f1")];
  const saved = createCloudDocument({ api, elements: numbered, appState: {}, tab: { type: "canvas", mode: "infinity" } });
  assert.equal(resolveCloudTabMode(JSON.parse(JSON.stringify(saved))), "");
  assert.equal(resolveCloudTabMode(createCloudDocument({ api, elements: numbered, appState: {}, tab: { type: "frames" } })), "frames");
  assert.equal(resolveCloudTabMode({ elements: [frame("f1", 1, { updated: Date.UTC(2026, 11, 10) })] }), "frames");
});

test("frame edits change the fingerprint so a rename/move triggers a cloud save", () => {
  const before = sceneFingerprint(elements);
  const renamed = elements.map((e) => (e.id === "f1" ? { ...e, name: "Opening", version: e.version + 1, versionNonce: 77 } : e));
  assert.notEqual(sceneFingerprint(renamed), before);
  assert.equal(hasCloudSceneChange([frame("only", 1)]), true);
});

test("a deleted frame tombstone is not persisted but an emptied board may still save", () => {
  const doc = createCloudDocument({ api, elements: [frame("a", 1), frame("b", 2, { isDeleted: true })], appState: {}, tab: { type: "frames" } });
  assert.deepEqual(doc.elements.map((e) => e.id), ["a"]);
  const emptied = createCloudDocument({ api, elements: [frame("a", 1, { isDeleted: true })], appState: {}, tab: { type: "frames" }, allowEmpty: true });
  assert.equal(emptied.elements.length, 0);
});

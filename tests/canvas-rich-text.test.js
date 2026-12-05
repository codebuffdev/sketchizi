import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitizeCloudAppState } from "../src/features/workspace/cloudDocument.js";
import { parseDrawing, serializeDrawing } from "../src/fileSystem.js";
import { createCloudDocument } from "../src/features/workspace/cloudDocument.js";
import { sceneFingerprint } from "../src/features/workspace/cloudSaveGuard.js";
import { allowsEmptyCloudSave, hasCloudSceneChange } from "../src/features/workspace/cloudSavePolicy.js";

const layer = readFileSync(new URL("../src/features/canvas/CanvasRichTextLayer.jsx", import.meta.url), "utf8");
const canvas = readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");

test("cloud appState preserves rich note records with bounded, normalized fields", () => {
  const safe = sanitizeCloudAppState({
    scrollX: 2, zoom: { value: 1.5 }, collaborators: new Map(),
    sketchiziRichTextBoxes: [
      { id: "note-1", x: 12, y: 18, width: 900, fontStyle: "sketch", accent: "emerald", html: "<p>hello</p>", text: "hello" },
      { id: "note-2", width: 80, fontStyle: "unknown", accent: "purple", html: "<b>world</b>", text: "world" },
      null,
      { x: 1, y: 2 },
    ],
  });
  assert.deepEqual(safe.sketchiziRichTextBoxes, [
    { id: "note-1", x: 12, y: 18, width: 720, fontStyle: "sketch", accent: "emerald", html: "<p>hello</p>", text: "hello" },
    { id: "note-2", x: 0, y: 0, width: 210, fontStyle: "sans", accent: "open", html: "<b>world</b>", text: "world" },
  ]);
  assert.equal(safe.scrollX, 2);
  assert.equal(safe.zoom.value, 1.5);
  assert.equal("collaborators" in safe, false);
});

test("rich note UI is mounted as a separate canvas layer without replacing Excalidraw", () => {
  assert.match(canvas, /<CanvasRichTextLayer canvasRootRef=\{canvasRootRef\}/);
  assert.match(canvas, /<Excalidraw[\s\S]*?onChange=\{handleSceneChange\}/);
  assert.match(layer, /contentEditable=\{canEdit\}/);
  assert.match(layer, /selectionchange/);
  assert.match(layer, /getBoundingClientRect\(\)/);
});

test("rich note records contain stable placement, width, style, accent, HTML and plain text", () => {
  for (const field of ["id", "x", "y", "width", "fontStyle", "accent", "html", "text"]) {
    assert.match(layer, new RegExp(field));
  }
  assert.match(layer, /MIN_WIDTH = 210/);
  assert.match(layer, /MAX_WIDTH = 720/);
  assert.match(layer, /sanitizeCanvasRichTextHtml/);
});

test("keyboard and selection actions are present for WYSIWYG editing", () => {
  assert.match(layer, /event\.metaKey \|\| event\.ctrlKey/);
  assert.match(layer, /insertUnorderedList/);
  assert.match(layer, /insertOrderedList/);
  assert.match(layer, /function indentListItem/);
  assert.match(layer, /function outdentListItem/);
  assert.match(layer, /function exitEmptyListItem/);
  assert.match(layer, /savedRange\.current/);
  assert.match(layer, /command === "highlight"/);
});

test("Sketchizi drawing JSON round-trips rich note appState for local files and exports", () => {
  const boxes = [{ id: "note-roundtrip", x: 25, y: 40, width: 410, fontStyle: "sketch", accent: "sky", html: "<h2>Title</h2><p>Body <strong>bold</strong></p>", text: "Title\nBody bold" }];
  const serialized = serializeDrawing({
    format: "sketchizi", elements: [], appState: { zoom: { value: 1 }, sketchiziRichTextBoxes: boxes },
    files: {}, metadata: {}, extensions: {},
  });
  const restored = parseDrawing(serialized);
  assert.deepEqual(restored.appState.sketchiziRichTextBoxes, boxes);
});

test("rich-text-only edits participate in cloud change detection and fingerprints", () => {
  const first = { sketchiziRichTextBoxes: [{ id: "note", text: "first", html: "<p>first</p>" }] };
  const second = { sketchiziRichTextBoxes: [{ id: "note", text: "second", html: "<p>second</p>" }] };
  assert.equal(hasCloudSceneChange([], first), true);
  assert.equal(allowsEmptyCloudSave([], first), true);
  assert.notEqual(sceneFingerprint([], {}, first), sceneFingerprint([], {}, second));
});

test("a canvas containing only rich notes can be saved to Cloud Workspace", () => {
  const appState = { sketchiziRichTextBoxes: [{ id: "note-only", x: 10, y: 20, width: 320, fontStyle: "sans", accent: "open", html: "<p>Only note</p>", text: "Only note" }] };
  const document = createCloudDocument({
    api: { getSceneElements: () => [], getFiles: () => ({}), getAppState: () => appState },
    elements: [], appState,
  });
  assert.deepEqual(document.elements, []);
  assert.equal(document.appState.sketchiziRichTextBoxes[0].text, "Only note");
});

import test from "node:test";
import assert from "node:assert/strict";
import { parseDrawing } from "../src/fileSystem.js";
import { hasSavedView } from "../src/features/canvas/showElements.js";

const file = (appState) => parseDrawing(JSON.stringify({ type: "excalidraw", version: 2, elements: [], appState, files: {} })).appState;

test("a file that says where the canvas was left keeps that view, any other file has none", () => {
  assert.deepEqual([file({ scrollX: 5, scrollY: 0, zoom: { value: 2 } })].map(({ scrollX, scrollY, zoom }) => [scrollX, scrollY, zoom.value]), [[5, 0, 2]]);
  assert.equal(file({ scrollX: 5, scrollY: 0 }).zoom.value, 1);
  assert.equal(hasSavedView(file({})), false);
  assert.equal(hasSavedView(file({ viewBackgroundColor: "#ffffff" })), false);
});

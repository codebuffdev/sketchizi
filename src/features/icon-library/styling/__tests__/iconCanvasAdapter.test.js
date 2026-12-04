import test from "node:test";
import assert from "node:assert/strict";
import { applyIconStyleToSelection } from "../iconCanvasAdapter.js";
test("original mode changes only selected icon and preserves original asset", async () => {
  const elements = [
    { id: "one", type: "image", fileId: "shared", opacity: 100, version: 1, customData: { diagramIcon: true, iconId: "a" } },
    { id: "two", type: "image", fileId: "shared", opacity: 100, version: 1, customData: { diagramIcon: true, iconId: "b" } },
  ];
  let updatedScene;
  const api = {
    getSceneElementsIncludingDeleted: () => elements,
    getFiles: () => ({ shared: { id: "shared", dataURL: "data:image/svg+xml;base64,PHN2Zy8+", mimeType: "image/svg+xml" } }),
    updateScene: (payload) => { updatedScene = payload.elements; }, addFiles: () => {},
  };
  const result = await applyIconStyleToSelection({ api, elements: [elements[0]], style: { mode: "original", opacity: 55 } });
  assert.equal(result.updated, 1); assert.equal(updatedScene[0].opacity, 55); assert.equal(updatedScene[1].opacity, 100);
  assert.equal(updatedScene[0].fileId, "shared"); assert.equal(updatedScene[1].fileId, "shared");
});
test("unsupported raster transformations leave the scene unchanged", async () => {
  const element = { id: "one", type: "image", fileId: "photo", opacity: 100, version: 1, customData: { diagramIcon: true } };
  let called = false;
  const api = { getSceneElementsIncludingDeleted: () => [element], getFiles: () => ({ photo: { id: "photo", dataURL: "data:image/jpeg;base64,AA==", mimeType: "image/jpeg" } }), updateScene: () => { called = true; }, addFiles: () => {} };
  const result = await applyIconStyleToSelection({ api, elements: [element], style: { mode: "monochrome", primaryColor: "#123456" } });
  assert.equal(result.updated, 0); assert.equal(called, false); assert.equal(result.skipped, 1);
});

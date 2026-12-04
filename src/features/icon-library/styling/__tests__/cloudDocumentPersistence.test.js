import test from "node:test";
import assert from "node:assert/strict";
import { createCloudDocument } from "../../../workspace/cloudDocument.js";

test("cloud documents retain original icon assets as well as the active styled file", () => {
  const files = {
    active: { id: "active", dataURL: "data:image/svg+xml;base64,PHN2Zy8+", mimeType: "image/svg+xml" },
    original: { id: "original", dataURL: "data:image/svg+xml;base64,PHN2Zy8+", mimeType: "image/svg+xml" },
  };
  const document = createCloudDocument({
    api: { getFiles: () => files, getAppState: () => ({}) },
    elements: [{ id: "icon", type: "image", fileId: "active", customData: { diagramIcon: true, iconMetadata: { originalFileId: "original" } } }],
  });
  assert.deepEqual(Object.keys(document.files).sort(), ["active", "original"]);
  assert.equal(document.elements[0].fileId, "active");
});

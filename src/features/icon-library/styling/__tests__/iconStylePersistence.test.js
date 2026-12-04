import test from "node:test";
import assert from "node:assert/strict";
import { createIconMetadata, getOriginalIconFileId, getPersistedIconStyle, normalizeIconCustomData } from "../iconStylePersistence.js";
test("canonical metadata preserves legacy resource fields", () => {
  const element = { type: "image", fileId: "original-1", customData: { diagramIcon: true, awsResource: { awsResourceId: "aws-1" }, awsResourcePart: "icon", iconId: "lambda", iconSource: "aws" } };
  const data = normalizeIconCustomData(element, "original-1");
  assert.equal(data.awsResource.awsResourceId, "aws-1"); assert.equal(data.awsResourcePart, "icon");
  assert.equal(data.iconMetadata.originalFileId, "original-1"); assert.equal(data.iconMetadata.source, "aws");
  assert.equal(data.iconStyle.mode, "original");
});
test("legacy icons default to original and current file fallback", () => {
  const element = { type: "image", fileId: "legacy-file", customData: { diagramIcon: true } };
  assert.equal(getOriginalIconFileId(element), "legacy-file");
  assert.equal(getPersistedIconStyle(element).mode, "original");
});
test("canonical metadata retains source identity", () => {
  assert.deepEqual(createIconMetadata({ source: "custom", iconId: "custom-1", format: "svg", originalFileId: "file-1" }), {
    schemaVersion: 1, source: "custom", iconId: "custom-1", format: "svg", originalFileId: "file-1",
  });
});

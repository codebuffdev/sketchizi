import test from "node:test";
import assert from "node:assert/strict";
import { resolveCloudLimitBytes, resolveMaxImageBytes } from "../src/features/canvas/imageImport/imageSizePolicy.js";
import { getDiagramBytes, loadFullDocument } from "../src/features/workspace/diagramSize.js";

const MB = 1024 * 1024;

test("cloud document limit: admin 4 MB, free 2 MB, server value wins, Pro is not capped by a guess", () => {
  assert.equal(resolveCloudLimitBytes({ admin: true, role: "admin" }), 4 * MB);
  assert.equal(resolveCloudLimitBytes({ admin: false, role: "free", diagramLimit: 3 }), 2 * MB);
  assert.equal(resolveCloudLimitBytes({ admin: false, role: "pro", maxDocumentBytes: 10 * MB }), 10 * MB);
  assert.equal(resolveCloudLimitBytes({ admin: false, role: "pro" }), Infinity);
  assert.equal(resolveCloudLimitBytes({ admin: false, role: "free", maxDocumentBytes: 0 }), 2 * MB);
});

test("per-image limit: Pro without a server value is not blocked at 2 MB, free still is", () => {
  assert.equal(resolveMaxImageBytes({ role: "pro" }), Infinity);
  assert.equal(resolveMaxImageBytes({ plan: "pro" }), Infinity);
  assert.equal(resolveMaxImageBytes({ role: "pro", limits: { maxImageSizeBytes: 8 * MB } }), 8 * MB);
  assert.equal(resolveMaxImageBytes({ role: "free" }), 2 * MB);
});

test("list rows report size from serializedBytes even when files are omitted", () => {
  assert.equal(getDiagramBytes({ id: "a", serializedBytes: 5 * MB, document: { elements: [] } }), 5 * MB);
});

test("a list row without files is never treated as a full document", async () => {
  let fetched = 0;
  const row = { id: "a", name: "A", document: { elements: [{ id: "e" }] } };
  const { document } = await loadFullDocument(row, async () => { fetched += 1; return { id: "a", name: "A", document: { elements: [{ id: "e" }], files: { f: { dataURL: "data:image/png;base64,AA==" } } } }; });
  assert.equal(fetched, 1);
  assert.ok(document.files.f);
});

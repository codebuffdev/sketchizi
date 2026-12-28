import test from "node:test";
import assert from "node:assert/strict";
import { buildClosedTabRecord, buildTabRecord, restoreClosedTab } from "../src/features/workspace/closedTabs.js";
import { withTabName } from "../src/features/workspace/tabLabel.js";
import { signTab, sameSign } from "../src/features/workspace/tabMerge.js";
import { describeTabSync, getTabCloudMeta, getTabStatusClass } from "../src/features/workspace/tabCloudState.js";

const note = { id: "t1", name: "Plan", type: "markdown", browserFileId: "file-1", markdownDoc: { title: "Plan", text: "a b" }, snapshot: { elements: [], file: null } };

test("a file holds the tab without its ties, and opens under the same id", () => {
  const record = buildTabRecord(note, note.snapshot);
  assert.equal(record.tab.browserFileId, undefined);
  const tab = restoreClosedTab(record, []);
  assert.equal(tab.id, "t1");
  assert.equal(tab.markdownDoc.text, "a b");
  assert.ok(sameSign(signTab({ ...tab, browserFileId: "file-1" }), signTab(note)));
});

test("a recently closed copy is never tied to the file, and an empty tab can be saved but is not archived", () => {
  assert.equal(buildClosedTabRecord(note, note.snapshot).tab.browserFileId, undefined);
  const empty = { id: "t2", name: "Canvas 1", type: "canvas", snapshot: { elements: [] } };
  assert.equal(buildClosedTabRecord(empty, empty.snapshot), null);
  assert.equal(buildTabRecord(empty, empty.snapshot).name, "Canvas 1");
});

test("a new name reaches the page's own title", () => {
  assert.deepEqual(withTabName(note, "New").markdownDoc, { title: "New", text: "a b" });
  assert.equal(withTabName({ id: "c", name: "x", type: "canvas" }, "y").name, "y");
});

test("the tab says where it is saved; a cloud or disk file goes first", () => {
  const meta = getTabCloudMeta(note);
  assert.equal(describeTabSync(meta), "Saved in this browser");
  assert.equal(getTabStatusClass(meta), "is-saved");
  assert.equal(getTabStatusClass(meta, "error"), "is-error");
  assert.equal(getTabCloudMeta({ ...note, snapshot: { file: { name: "x" } } }).syncStatus, "file");
  assert.equal(getTabCloudMeta({ ...note, browserFileId: undefined }).syncStatus, "draft");
});

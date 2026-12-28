import test from "node:test";
import assert from "node:assert/strict";
import { buildClosedTabRecord, buildTabRecord, restoreClosedTab } from "../src/features/workspace/closedTabs.js";
import { withTabName } from "../src/features/workspace/tabLabel.js";
import { signTab, sameSign } from "../src/features/workspace/tabMerge.js";
import { matchBrowserFile, sourceOfTab } from "../src/features/files/browserFileMatch.js";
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
  assert.equal(getTabCloudMeta({ ...note, snapshot: { file: { name: "x", handle: {} } } }).syncStatus, "file");
  assert.equal(getTabCloudMeta({ ...note, snapshot: { file: { name: "x" } } }).syncStatus, "browser", "a download is only a copy");
  assert.equal(getTabCloudMeta({ ...note, browserFileId: undefined }).syncStatus, "draft");
});

test("the same document goes into the file it already has", () => {
  const cloud = { snapshot: { cloudSession: { active: true, diagramId: "d1", providerId: "p" } } };
  assert.equal(sourceOfTab(cloud), "cloud:p:d1");
  assert.equal(sourceOfTab({ snapshot: { file: { id: "f1", name: "a", handle: {} } } }), "disk:f1");
  assert.equal(sourceOfTab({ notionLive: { pageId: "n1" }, snapshot: {} }), "notion:n1");
  assert.equal(sourceOfTab({ snapshot: { file: null } }), "");
  const files = [
    { id: "a", name: "Plan", type: "markdown", source: "cloud:p:d1", copiedAt: 5, updatedAt: 5 },
    { id: "b", name: "Notes", type: "markdown", updatedAt: 4 },
    { id: "c", name: "Edited", type: "markdown", source: "cloud:p:d2", copiedAt: 1, updatedAt: 3 },
  ];
  const match = (query) => { const found = matchBrowserFile(files, { source: "", type: "markdown", ...query }); return found && [found.file.id, found.sure]; };
  assert.deepEqual(match({ source: "cloud:p:d1", name: "Renamed since" }), ["a", true]);
  assert.deepEqual(match({ source: "cloud:p:d2", name: "Edited" }), ["c", false], "the copy was edited on its own");
  assert.deepEqual(match({ name: " notes " }), ["b", false], "only the name is the same");
  assert.deepEqual(match({ source: "cloud:p:d9", name: "Notes" }), ["b", false], "saved before files knew their source");
  assert.equal(match({ source: "cloud:p:d9", name: "Plan" }), null, "another document of that name");
  assert.equal(match({ name: "Notes", type: "canvas" }), null);
});

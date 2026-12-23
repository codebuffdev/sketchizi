import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStoredTabs, pickStartupTab, planCloudRefresh } from "../src/features/workspace/startupTabs.js";

const el = (id, version = 1) => ({ id, type: "rectangle", version, versionNonce: version });
const cloudTab = (id, diagramId, extra = {}) => ({ id, name: id, snapshot: { cloudSession: { active: true, diagramId } }, ...extra });

test("saved tabs keep their type, and a legacy tab with chapters becomes a Pages tab", () => {
  const tabs = normalizeStoredTabs([
    { id: "a", name: "A", type: "markdown", chapters: [{ id: "c" }] },
    { id: "b", name: "B", snapshot: { chapters: [{ id: "c" }] } },
    { id: "c", name: "C", type: "page" },
    { id: "d", name: "D" },
  ]);
  assert.deepEqual(tabs.map((tab) => tab.type), ["markdown", "pages", "pages", undefined]);
});

test("the page opens on the diagram in the address, else on the tab that was active", () => {
  const tabs = [cloudTab("a", "one"), { id: "b", active: true }, cloudTab("c", "two")];
  assert.equal(pickStartupTab(tabs).id, "b");
  assert.equal(pickStartupTab(tabs, "two").id, "c");
  assert.equal(pickStartupTab(tabs, "missing").id, "b");
  assert.equal(pickStartupTab([{ id: "x" }]).id, "x");
  assert.equal(pickStartupTab([]), null);
});

const plan = (patch) => planCloudRefresh({
  shownElements: [el("a")], currentElements: [el("a")], remoteElements: [el("a")],
  startState: "saved", currentState: "saved", knownRevision: 3, remoteRevision: 3, ...patch,
});

test("the server's copy replaces an untouched tab only when it differs", () => {
  assert.equal(plan({}), "same");
  assert.equal(plan({ remoteRevision: 4, remoteElements: [el("a", 2), el("b")] }), "replace");
});

test("an edit made before the server answered is never replaced", () => {
  const remote = { remoteRevision: 4, remoteElements: [el("a"), el("far")] };
  assert.equal(plan({ ...remote, currentElements: [el("a"), el("new")] }), "keep");
  assert.equal(plan({ ...remote, currentElements: [{ ...el("a"), isDeleted: true }] }), "keep");
  for (const currentState of ["pending", "saving", "conflict", "error"]) assert.equal(plan({ ...remote, currentState }), "keep");
  assert.equal(plan({ ...remote, startState: "error", currentState: "error" }), "replace", "an error from an earlier visit is not a new edit");
});

test("a reply older than this page's own save is ignored", () => {
  assert.equal(plan({ knownRevision: 5, remoteRevision: 4, remoteElements: [] }), "ignore");
});

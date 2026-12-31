import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore, createOfflineStore, STORES } from "../src/features/offline/kvStore.js";
import { mergeScenes, elementSignatures, sameScene, describeMerge } from "../src/features/offline/sceneMerge.js";

const el = (id, version, versionNonce = 1, extra = {}) => ({ id, version, versionNonce, ...extra });
const ids = (doc) => doc.elements.map((e) => `${e.id}:${e.version}`).join(",");

test("memory store keeps copies, lists by prefix and clears", async () => {
  const store = createMemoryStore();
  const value = { a: 1 };
  await store.put(STORES.OUTBOX, "x1", value);
  value.a = 2;
  assert.deepEqual(await store.get(STORES.OUTBOX, "x1"), { a: 1 });
  await store.put(STORES.OUTBOX, "x2", { b: 1 });
  await store.put(STORES.OUTBOX, "y1", { c: 1 });
  assert.deepEqual((await store.list(STORES.OUTBOX, "x")).map((row) => row.key), ["x1", "x2"]);
  await store.clear(STORES.OUTBOX);
  assert.equal((await store.list(STORES.OUTBOX)).length, 0);
});

test("offline store degrades to memory when IndexedDB is unusable, and says so", async () => {
  const broken = {
    kind: "indexeddb",
    get: async () => { throw Object.assign(new Error("IndexedDB is not available in this browser."), { name: "Error" }); },
    put: async () => { throw Object.assign(new Error("denied"), { name: "SecurityError" }); },
    delete: async () => {}, list: async () => [], clear: async () => {},
  };
  const store = createOfflineStore({ primary: broken, fallback: createMemoryStore() });
  assert.equal(store.degraded, false);
  await store.put(STORES.META, "k", { v: 1 });
  assert.equal(store.degraded, true);
  assert.equal(store.kind, "memory");
  assert.deepEqual(await store.get(STORES.META, "k"), { v: 1 });
});

test("a quota error is not hidden by the fallback", async () => {
  const quota = { kind: "indexeddb", put: async () => { throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); } };
  const store = createOfflineStore({ primary: quota, fallback: createMemoryStore() });
  await assert.rejects(() => store.put(STORES.META, "k", 1), /full/);
  assert.equal(store.degraded, false);
});

test("three-way merge: edits from both sides, additions, and honoured deletions", () => {
  const base = [el("a", 1), el("b", 1), el("c", 1), el("f", 1)];
  const baseSigs = elementSignatures(base);
  const local = [el("a", 2), el("c", 1), el("d", 1), el("f", 1)]; // edited a, deleted b, added d
  const remote = [el("a", 1), el("b", 1), el("c", 2), el("e", 1)]; // edited c, added e, deleted f
  const { document, stats, contestedIds } = mergeScenes({ local: { elements: local }, remote: { elements: remote }, baseSigs });
  assert.equal(ids(document), "a:2,c:2,d:1,e:1");
  assert.equal(stats.contested, 0);
  assert.equal(stats.localDeleted, 1);
  assert.equal(stats.remoteDeleted, 1);
  assert.deepEqual(contestedIds, []);
});

test("an element edited on both sides is contested: newest version wins, ties use versionNonce", () => {
  const baseSigs = elementSignatures([el("a", 1, 9)]);
  const higher = mergeScenes({ local: { elements: [el("a", 3, 5)] }, remote: { elements: [el("a", 2, 5)] }, baseSigs });
  assert.equal(ids(higher.document), "a:3");
  assert.deepEqual(higher.contestedIds, ["a"]);
  const tie = mergeScenes({ local: { elements: [el("a", 2, 8)] }, remote: { elements: [el("a", 2, 3)] }, baseSigs });
  assert.equal(tie.document.elements[0].versionNonce, 3);
});

test("an edit beats a delete, in both directions", () => {
  const baseSigs = elementSignatures([el("a", 1), el("b", 1)]);
  const r = mergeScenes({ local: { elements: [el("a", 2)] }, remote: { elements: [el("b", 2)] }, baseSigs });
  // local edited a (remote deleted it) and deleted b (remote edited it)
  assert.equal(ids(r.document), "a:2,b:2");
  assert.equal(r.stats.contested, 2);
});

test("without a base nothing is treated as deleted: the union is kept", () => {
  const r = mergeScenes({ local: { elements: [el("a", 1)] }, remote: { elements: [el("b", 1)] }, baseSigs: null });
  assert.equal(ids(r.document), "a:1,b:1");
  assert.equal(r.stats.hasBase, false);
});

test("files are merged by id and limited to what the merged scene references", () => {
  const r = mergeScenes({
    local: { elements: [el("img1", 1, 1, { fileId: "f1" })], files: { f1: { id: "f1" }, orphan: { id: "orphan" } } },
    remote: { elements: [el("img2", 1, 1, { fileId: "f2" })], files: { f2: { id: "f2" } } },
    baseSigs: {},
  });
  assert.deepEqual(Object.keys(r.document.files).sort(), ["f1", "f2"]);
});

test("fractional indices decide the stacking order when every element has one", () => {
  const r = mergeScenes({
    local: { elements: [el("a", 1, 1, { index: "a2" })] },
    remote: { elements: [el("b", 1, 1, { index: "a1" })] },
    baseSigs: {},
  });
  assert.deepEqual(r.document.elements.map((e) => e.id), ["b", "a"]);
});

test("sameScene ignores order and describeMerge is readable", () => {
  assert.equal(sameScene([el("a", 1), el("b", 2)], [el("b", 2), el("a", 1)]), true);
  assert.equal(sameScene([el("a", 1)], [el("a", 2)]), false);
  const text = describeMerge({ remoteAdded: 2, remoteEdited: 1, remoteDeleted: 0, contested: 1, lost: 1 });
  assert.match(text, /2 added, 1 edited/);
  assert.match(text, /edited in both places; the other version is kept in a conflicted copy/);
  assert.doesNotMatch(describeMerge({ remoteAdded: 0, remoteEdited: 1, remoteDeleted: 0, contested: 1, lost: 0 }), /copy/, "nothing was lost");
});

test("`losing` holds the versions that were not chosen, whichever side they come from", () => {
  const at = (id, version, x) => el(id, version, 1, { x }), baseSigs = elementSignatures([at("a", 1, 0), at("b", 1, 0), at("c", 1, 0)]);
  const { document, losing, stats } = mergeScenes({
    local: { elements: [at("a", 5, 10), at("b", 2, 10), at("c", 1, 0), at("mine", 1, 0)] },
    remote: { elements: [at("a", 2, 99), at("b", 5, 99), at("c", 2, 7)] }, baseSigs,
  });
  const places = (doc) => Object.fromEntries(doc.elements.map((element) => [element.id, element.x]));
  assert.deepEqual(places(document), { a: 10, b: 99, c: 7, mine: 0 });
  assert.deepEqual(places(losing), { a: 99, b: 10, c: 7, mine: 0 });
  assert.equal(stats.lost, 2);
});

test("a new version number alone, and an edit kept over a deletion, lose nothing: no copy", () => {
  const baseSigs = elementSignatures([el("a", 1), el("b", 1)]);
  assert.equal(mergeScenes({ local: { elements: [el("a", 3), el("b", 2)] }, remote: { elements: [el("a", 2)] }, baseSigs }).losing, null);
});

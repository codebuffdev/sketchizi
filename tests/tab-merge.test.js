import test from "node:test";
import assert from "node:assert/strict";
import { applyLeaving, idsFromOthers, planTabWrite, signTab } from "../src/features/workspace/tabMerge.js";

const note = (id, text, extra = {}) => ({ id, name: id, type: "markdown", markdownDoc: { text }, ...extra });
/** Stored tabs and windows that write to them, as persistence.js does. */
const storage = () => ({ tabs: [], revs: {}, replaced: [] });
const openWindow = (store, windowId) => {
  let known = new Map(store.tabs.map((tab) => [tab.id, { rev: store.revs[tab.id], sign: signTab(tab) }]));
  let number = 0;
  return {
    save(tabs, options = {}) {
      number += 1;
      const plan = planTabWrite({ tabs, revs: store.revs, stored: store.tabs, known, windowId, rev: `${windowId}.${number}`, ...options });
      store.tabs = plan.tabs; store.revs = plan.revs; store.replaced.push(...plan.replaced); known = plan.known;
      return plan;
    },
    known: () => known,
  };
};
const texts = (store) => Object.fromEntries(store.tabs.map((tab) => [tab.id, tab.markdownDoc.text]));

test("two windows keep each other's tabs, and a closed tab stays closed", () => {
  const store = storage();
  const a = openWindow(store, "a"); a.save([note("1", "one")]);
  const b = openWindow(store, "b"); b.save([note("1", "one"), note("2", "two")]);
  a.save([note("1", "one more")]);
  assert.deepEqual(texts(store), { 1: "one more", 2: "two" });
  a.save([]);
  assert.deepEqual(texts(store), { 2: "two" });
});

test("a tab only shown here keeps the version written in the other window; an edit here does not lose the other one", () => {
  const store = storage();
  const a = openWindow(store, "a"); a.save([note("1", "one"), note("2", "two")]);
  const b = openWindow(store, "b"); b.save([note("1", "one, by b"), note("2", "two")]);
  a.save([note("1", "one"), note("2", "two, by a")]);
  assert.deepEqual(texts(store), { 1: "one, by b", 2: "two, by a" });
  assert.deepEqual(store.replaced, []);
  a.save([note("1", "one, by a"), note("2", "two, by a")]);
  assert.equal(texts(store)[1], "one, by a");
  assert.deepEqual(store.replaced.map((tab) => tab.markdownDoc.text), ["one, by b"]);
});

test("closing a tab that another window went on with does not delete that work", () => {
  const store = storage();
  const a = openWindow(store, "a"); a.save([note("1", "one"), note("2", "two")]);
  openWindow(store, "b").save([note("1", "one, by b"), note("2", "two")]);
  a.save([note("2", "two")]);
  assert.equal(texts(store)[1], "one, by b");
});

test("a window that could not read the stored tabs adds its own and replaces nothing", () => {
  const store = storage();
  openWindow(store, "a").save([note("canvas-1", "old work")]);
  const blind = openWindow(storage(), "b");
  blind.save.call(null, [], {}); // it knows of nothing
  const plan = planTabWrite({ tabs: [note("canvas-1", "new")], revs: store.revs, stored: store.tabs, known: new Map(), windowId: "b", rev: "b.1", freshId: (tab) => `${tab.id}-kept` });
  assert.deepEqual(plan.tabs.map((tab) => [tab.id, tab.markdownDoc.text]), [["canvas-1-kept", "old work"], ["canvas-1", "new"]]);
});

test("moving the camera is not an edit, drawing is, and only versions of other windows ask for the stored list", () => {
  const canvas = (version, scrollX) => ({ id: "c", type: "canvas", snapshot: { elements: [{ id: "e", version, versionNonce: version }], appState: { scrollX } } });
  const store = storage();
  const a = openWindow(store, "a");
  a.save([canvas(1, 0)]);
  assert.equal(a.save([canvas(1, 50)]).changed.length, 0);
  assert.equal(store.tabs[0].snapshot.appState.scrollX, 50);
  assert.equal(a.save([canvas(2, 50)]).changed.length, 1);
  assert.deepEqual(idsFromOthers({ revs: store.revs, known: a.known(), windowId: "a" }), []);
  openWindow(store, "b").save([canvas(3, 0)]);
  assert.deepEqual(idsFromOthers({ revs: store.revs, known: a.known(), windowId: "a" }), ["c"]);
});

test("the last words of a closed window are put back, unless they were stored after all", () => {
  const stored = [note("1", "one"), note("2", "two")];
  const leaving = { windowId: "a", number: 3, tabs: [note("1", "one, last words"), note("9", "new")], known: { 1: "a.3", 2: "a.1" }, removed: ["2"] };
  assert.deepEqual(applyLeaving(stored, { 1: "a.3", 2: "a.1" }, leaving).tabs.map((tab) => tab.markdownDoc.text), ["one, last words", "new"]);
  assert.equal(applyLeaving([note("1", "stored later")], { 1: "a.4" }, leaving).tabs[0].markdownDoc.text, "stored later");
  const race = applyLeaving([note("1", "by b")], { 1: "b.7" }, leaving);
  assert.equal(race.tabs[0].markdownDoc.text, "by b");
  assert.equal(race.replaced[0].markdownDoc.text, "one, last words");
  const pictures = applyLeaving([{ id: "c", snapshot: { files: { f: 1 } } }], { c: "a.1" }, { windowId: "a", number: 1, tabs: [{ id: "c", snapshot: { files: {}, elements: [] } }], known: { c: "a.1" } });
  assert.deepEqual(pictures.tabs[0].snapshot.files, { f: 1 });
});

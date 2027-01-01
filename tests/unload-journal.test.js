import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/features/offline/kvStore.js";
import { createOutbox } from "../src/features/offline/outbox.js";
import { createUnloadJournal, JOURNAL_PREFIX } from "../src/features/offline/unloadJournal.js";
import { createBaseTracker, createDiagramCache } from "../src/features/offline/diagramCache.js";
import { elementSignatures } from "../src/features/offline/sceneMerge.js";

const SCOPE = "cloud#u1";
const el = (id, version, versionNonce = 1, extra = {}) => ({ id, version, versionNonce, ...extra });
const doc = (elements, files = {}) => ({ elements, files, appState: {}, metadata: {}, extensions: {}, format: "excalidraw" });

function memoryStorage(limit = Infinity) {
  const map = new Map();
  return {
    map, get length() { return map.size; }, key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null, removeItem: (k) => { map.delete(k); },
    setItem(k, v) { if (v.length > limit) throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); map.set(k, v); },
  };
}
function setup({ limit, loadFiles } = {}) {
  const store = createMemoryStore();
  const clock = { t: 1000 };
  const now = () => clock.t;
  const outbox = createOutbox({ store, now });
  const area = memoryStorage(limit);
  const journal = createUnloadJournal({ outbox, storage: () => area, loadFiles, now });
  return { store, outbox, area, journal, clock };
}
const base = [el("a", 1)];
const edit = (over = {}) => ({ scope: SCOPE, diagramId: "d1", projectId: "p1", name: "Plan", format: "excalidraw", baseRevision: 3, baseSigs: elementSignatures(base), document: doc([el("a", 1), el("b", 1)]), ...over });
const ids = (document) => document.elements.map((e) => e.id).join();

test("a kept edit reaches the outbox once, with its base, and the copy is removed", async () => {
  const { journal, outbox, area } = setup();
  assert.equal(journal.put(edit()), true);
  await journal.restoreAll();
  const entry = await outbox.getSave(SCOPE, "d1");
  assert.equal(ids(entry.document), "a,b");
  assert.equal(entry.baseRevision, 3);
  assert.deepEqual(entry.baseSigs, elementSignatures(base));
  assert.equal(area.length, 0);
  await journal.restoreAll();
  assert.equal((await outbox.getSave(SCOPE, "d1")).seq, 1);
});

test("the next page shows the edit, also when the server moved on or already received it", async () => {
  const open = async (server) => {
    const { journal, outbox, store } = setup();
    journal.put(edit());
    await journal.restoreAll();
    const cache = createDiagramCache({ store, outbox, baseTracker: createBaseTracker() });
    const response = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => server });
    return { shown: ids(response.document).split(",").sort().join(), creates: await outbox.list({ kind: "create" }) };
  };
  const server = (revision, ...elements) => ({ id: "d1", projectId: "p1", name: "Plan", revision, document: doc(elements) });
  assert.equal((await open(server(3, el("a", 1)))).shown, "a,b");
  assert.equal((await open(server(9, el("a", 1), el("r", 1)))).shown, "a,b,r", "another device's work is merged, not replaced");
  const echoed = await open(server(4, el("a", 1), el("b", 1)));
  assert.equal(echoed.shown, "a,b");
  assert.equal(echoed.creates.length, 0, "an edit that did arrive is not reported as a conflict");
});

test("accounts and diagrams stay apart, and nothing is kept without an account", async () => {
  const { journal, outbox, area } = setup();
  journal.put(edit());
  journal.put(edit({ scope: "cloud#u2", document: doc([el("z", 1)]) }));
  journal.put(edit({ diagramId: "d2", document: doc([el("y", 1)]) }));
  assert.equal(journal.put(edit({ scope: null })), false);
  assert.equal(area.length, 3);
  await journal.restoreAll();
  assert.equal(ids((await outbox.getSave(SCOPE, "d1")).document), "a,b");
  assert.equal(ids((await outbox.getSave("cloud#u2", "d1")).document), "z");
  assert.equal(ids((await outbox.getSave(SCOPE, "d2")).document), "y");
});

test("the latest edit wins, and retries of an older one do not make it look newer", async () => {
  const older = setup();
  await older.outbox.recordSave(edit({ document: doc([el("old", 1)]) }));
  older.clock.t = 2000;
  older.journal.put(edit());
  older.clock.t = 3000;
  await older.outbox.markAttempt((await older.outbox.getSave(SCOPE, "d1")).key, { error: "x" });
  await older.journal.restoreAll();
  assert.equal(ids((await older.outbox.getSave(SCOPE, "d1")).document), "a,b");

  const newer = setup();
  newer.journal.put(edit());
  newer.clock.t = 2000;
  await newer.outbox.recordSave(edit({ document: doc([el("newest", 1)]) }));
  await newer.journal.restoreAll();
  assert.equal(ids((await newer.outbox.getSave(SCOPE, "d1")).document), "newest");
  assert.equal(newer.area.length, 0);
});

test("when images do not fit, the edit is kept without them and they are looked up again", async () => {
  const file = { id: "f1", dataURL: "x".repeat(5000) };
  const { journal, outbox } = setup({ limit: 2000, loadFiles: async (_entry, fileIds) => Object.fromEntries(fileIds.map((id) => [id, file])) });
  assert.equal(journal.put(edit({ document: doc([el("img", 1, 1, { fileId: "f1" })], { f1: file }) })), true);
  await journal.restoreAll();
  assert.deepEqual((await outbox.getSave(SCOPE, "d1")).document.files, { f1: file });
});

test("storage trouble never throws, and a copy that could not be queued is not lost", async () => {
  const full = setup({ limit: 10 });
  assert.equal(full.journal.put(edit()), false);
  const { area, clock } = setup();
  const broken = createUnloadJournal({ outbox: { getSave: async () => null, recordSave: async () => { throw new Error("disk"); } }, storage: () => area, now: () => clock.t });
  broken.put(edit());
  await broken.restoreAll();
  assert.equal(area.length, 1);
  const blocked = createUnloadJournal({ outbox: {}, storage: () => { throw new Error("denied"); } });
  assert.equal(blocked.put(edit()), false);
  await blocked.restoreAll();
  area.setItem(`${JOURNAL_PREFIX}junk`, "{");
  await setup().journal.restoreAll();
});

test("a diagram being saved right now is skipped, and a page brought back can forget its copy", async () => {
  const { journal, area } = setup();
  journal.put(edit());
  await journal.restoreAll({ skip: (id) => id === "d1" });
  assert.equal(area.length, 1);
  journal.remove(SCOPE, "d1");
  assert.equal(area.length, 0);
});

test("page-level saves take over what open editors still hold before doing their own work", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  assert.match(read("src/hooks/useDocumentPersistence.js"), /const flushPendingCloudSave = useCallback\(\(\) => \{\s*flushOpenEditors\(\);/);
  assert.match(read("src/hooks/useWorkspaceTabs.js"), /const flushCanvasTabs = \(\) => \{\s*if \(!canvasTabsRestoredRef\.current\) return;\s*flushOpenEditors\(\);/);
  for (const editor of ["src/features/markdown/MarkdownTab.jsx", "src/features/thinking/ThinkingBoard.jsx"]) assert.match(read(editor), /useFlushOnLeave\(flushSave\)/, editor);
});

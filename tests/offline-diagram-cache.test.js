import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/features/offline/kvStore.js";
import { createOutbox } from "../src/features/offline/outbox.js";
import { createDiagramCache, createBaseTracker, isOfflineFailure, MAX_CACHED_DIAGRAMS } from "../src/features/offline/diagramCache.js";
import { elementSignatures } from "../src/features/offline/sceneMerge.js";

const SCOPE = "cloud#u1";
const el = (id, version, versionNonce = 1) => ({ id, version, versionNonce });
const record = (revision, ...elements) => ({ id: "d1", projectId: "p1", name: "Plan", revision, document: { elements, files: {}, appState: {}, format: "excalidraw" } });

function setup({ online = true } = {}) {
  const store = createMemoryStore();
  const outbox = createOutbox({ store });
  const baseTracker = createBaseTracker();
  const state = { online };
  const cache = createDiagramCache({ store, outbox, baseTracker, isOnline: () => state.online });
  return { store, outbox, baseTracker, cache, state };
}
const offlineError = () => new TypeError("Failed to fetch");
const names = (response) => response.document.elements.map((e) => `${e.id}:${e.version}`).join(",");

test("online read caches the server copy and returns it untouched", async () => {
  const { cache } = setup();
  const server = record(3, el("a", 1));
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => server });
  assert.equal(out, server);
  assert.ok(await cache.recall(SCOPE, "d1"));
});

test("offline read serves the last cached copy and marks it", async () => {
  const { cache, state } = setup();
  await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(3, el("a", 1)) });
  state.online = false;
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => { throw new Error("no network call expected"); } });
  assert.equal(out.revision, 3);
  assert.deepEqual(out.offline, { fromCache: true, pendingChanges: false });
});

test("a network failure while 'online' (lie-fi, sleeping backend) also falls back to the cache", async () => {
  const { cache } = setup();
  await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(3, el("a", 1)) });
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => { throw offlineError(); } });
  assert.equal(out.offline.fromCache, true);
});

test("HTTP errors are never masked by the cache", async () => {
  const { cache } = setup();
  await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(3, el("a", 1)) });
  await assert.rejects(() => cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => { throw Object.assign(new Error("gone"), { status: 404 }); } }), /gone/);
  assert.equal(isOfflineFailure(Object.assign(new Error("x"), { status: 401 })), false);
  assert.equal(isOfflineFailure(Object.assign(new Error("x"), { status: 503 })), true);
});

test("offline and never opened here: a clear error, not a blank canvas", async () => {
  const { cache, state } = setup({ online: false });
  await assert.rejects(() => cache.read({ scope: SCOPE, id: "nope", fetchRemote: async () => record(1) }), (error) => error.code === "offline_unavailable");
  state.online = true;
});

test("pending local edits are shown on top of the cached copy (offline reload keeps your work)", async () => {
  const { cache, outbox, state } = setup();
  await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(3, el("a", 1)) });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 3, baseSigs: elementSignatures([el("a", 1)]), document: record(3, el("a", 2), el("b", 1)).document });
  state.online = false;
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => { throw new Error("no"); } });
  assert.equal(names(out), "a:2,b:1");
  assert.equal(out.revision, 3);
  assert.equal(out.offline.pendingChanges, true);
});

test("pending edits with nothing cached still reopen (record rebuilt from the queue)", async () => {
  const { cache, outbox, state } = setup({ online: false });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d9", projectId: "p1", name: "Offline only", baseRevision: 2, document: record(2, el("z", 4)).document });
  const out = await cache.read({ scope: SCOPE, id: "d9", fetchRemote: async () => { throw new Error("no"); } });
  assert.equal(out.name, "Offline only");
  assert.equal(names(out), "z:4");
  state.online = true;
});

test("online with pending edits and an unmoved server: local edits shown on the same revision", async () => {
  const { cache, outbox } = setup();
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 3, document: record(3, el("a", 2)).document });
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(3, el("a", 1)) });
  assert.equal(names(out), "a:2");
  assert.equal(out.revision, 3);
});

test("online with pending edits and a moved server: merged now and queued on the new revision", async () => {
  const { cache, outbox, baseTracker } = setup();
  const baseSigs = elementSignatures([el("a", 1), el("b", 1)]);
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", projectId: "p1", name: "Plan", baseRevision: 3, baseSigs, document: record(3, el("a", 2), el("b", 1)).document });
  const out = await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(6, el("a", 1), el("b", 2), el("c", 1)) });
  assert.equal(names(out), "a:2,b:2,c:1");
  assert.equal(out.revision, 6);
  assert.equal(out.offline.merged, true);
  const queued = await outbox.getSave(SCOPE, "d1");
  assert.equal(queued.baseRevision, 6);
  assert.equal(queued.document.elements.length, 3);
  assert.equal(baseTracker.get("d1").revision, 6);
});

test("without an identity scope the cache is a transparent pass-through", async () => {
  const { cache, store } = setup();
  const server = record(1, el("a", 1));
  assert.equal(await cache.read({ scope: null, id: "d1", fetchRemote: async () => server }), server);
  assert.equal((await store.list("diagrams")).length, 0);
});

test("clearScope wipes one account's cache, the cache is bounded, and pending edits survive sign-out", async () => {
  const { cache, outbox } = setup();
  await cache.read({ scope: SCOPE, id: "d1", fetchRemote: async () => record(1, el("a", 1)) });
  await cache.read({ scope: "cloud#u2", id: "d1", fetchRemote: async () => record(1, el("b", 1)) });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: record(1, el("a", 2)).document });
  await cache.clearScope(SCOPE);
  assert.equal(await cache.recall(SCOPE, "d1"), undefined);
  assert.ok(await cache.recall("cloud#u2", "d1"));
  assert.ok(await outbox.getSave(SCOPE, "d1"));

  for (let i = 0; i < MAX_CACHED_DIAGRAMS + 5; i += 1) {
    await cache.remember("cloud#u3", `d${i}`, { id: `d${i}` });
  }
  assert.equal(await cache.recall("cloud#u3", "d0"), undefined);
  assert.ok(await cache.recall("cloud#u3", `d${MAX_CACHED_DIAGRAMS + 4}`));
});

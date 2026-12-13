/**
 * Regression suite for "a pending sync entry that never goes away".
 * Drives the real outbox + sync engine against a fake server that behaves like the real backend:
 * strict If-Match revisions (409 otherwise), full document in the response, idempotent creates by clientId,
 * and the ability to apply a write but lose the response (the ambiguous timeout).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/features/offline/kvStore.js";
import { createOutbox, CLAIM_TTL_MS } from "../src/features/offline/outbox.js";
import { createSyncEngine, ENTRY_WATCHDOG_MS } from "../src/features/offline/syncEngine.js";
import { createBaseTracker } from "../src/features/offline/diagramCache.js";
import { StorageTargetMismatchError } from "../src/features/workspace/diagramOwnership.js";
import { deriveSyncSurface } from "../src/features/offline/syncNotices.js";

const SCOPE = "cloud#user-1";
const el = (id, version = 1) => ({ id, version, versionNonce: version });
const doc = (...elements) => ({ elements, files: {}, appState: {}, metadata: {}, extensions: {}, format: "excalidraw" });
const httpError = (status, extra = {}) => Object.assign(new Error(`HTTP ${status}`), { status, ...extra });
const timeoutError = () => Object.assign(new Error("The Cloud Workspace request timed out."), { code: "workspace_timeout" });

function fakeServer() {
  const s = {
    revision: 1, document: doc(el("a", 1)), puts: 0, mode: "up", loseNextResponse: false, creates: new Map(), tokenExpired: false,
    async saveDiagram(id, rev, document) {
      s.puts += 1;
      if (s.mode === "down") throw new TypeError("Failed to fetch");
      if (s.mode === "mismatch") throw new StorageTargetMismatchError({ ownerKey: "custom:x", activeKey: "cloud" });
      if (s.mode === "rejects") throw httpError(413);
      if (s.tokenExpired) throw httpError(401);
      if (Number(rev) !== s.revision) throw httpError(409);
      s.document = document; s.revision += 1;
      if (s.loseNextResponse) { s.loseNextResponse = false; throw timeoutError(); } // applied, but the client never hears
      return { id, revision: s.revision, document: s.document };
    },
    async getDiagram(id) { return { id, revision: s.revision, document: s.document }; },
    async createDiagram(d) {
      if (s.mode === "down") throw new TypeError("Failed to fetch");
      if (s.creates.has(d.clientId)) return s.creates.get(d.clientId); // idempotent
      const row = { id: `new-${s.creates.size + 1}`, name: d.name, revision: 1, document: d.document };
      s.creates.set(d.clientId, row);
      if (s.loseNextResponse) { s.loseNextResponse = false; throw timeoutError(); }
      return row;
    },
    async updateDiagram() { return {}; },
  };
  return s;
}

function rig({ server = fakeServer(), store = createMemoryStore(), clock = { t: 10_000 }, lock, online = { v: true } } = {}) {
  const outbox = createOutbox({ store, now: () => clock.t });
  const events = []; const timers = [];
  const engine = createSyncEngine({
    outbox, api: server, getScope: async () => SCOPE, isOnline: () => online.v, now: () => clock.t, lock, baseTracker: createBaseTracker(),
    emit: (e) => events.push(e), setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer() {},
    random: () => 0, makeId: () => "client-x",
  });
  return { server, store, outbox, engine, events, timers, clock, online };
}
const retryTimers = (timers) => timers.filter((t) => t.ms < ENTRY_WATCHDOG_MS);
const save = (outbox, extra = {}) => outbox.recordSave({ scope: SCOPE, diagramId: "d1", name: "Session 1", baseRevision: 1, document: doc(el("a", 2)), ...extra });

/* 1 ------------------------------------------------------------------------------------------------ */
test("1. a successful background save acknowledges and removes the queue entry", async () => {
  const r = rig(); await save(r.outbox);
  const summary = await r.engine.flush({ reason: "interval" });
  assert.equal(summary.done, 1);
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
  assert.equal(r.server.revision, 2);
  assert.equal(r.events.at(-1).type, "synced");
});

/* 2 + 3 -------------------------------------------------------------------------------------------- */
test("2. a failed network request keeps the entry, and nothing is surfaced for a temporary outage", async () => {
  const r = rig(); r.server.mode = "down"; const e = await save(r.outbox);
  const summary = await r.engine.flush({ reason: "interval" });
  assert.equal(summary.retry, 1);
  const kept = await r.outbox.get(e.key);
  assert.equal(kept.status, "pending");
  assert.deepEqual(kept.document, e.document, "the edit is intact");
  const surface = deriveSyncSurface({ entries: [kept], online: true, now: r.clock.t });
  assert.equal(surface.visible.length, 0, "a temporary outage must not pop a notification");
});

test("3. automatic retry (the engine's own backoff timer) eventually completes the save", async () => {
  const r = rig(); r.server.mode = "down"; await save(r.outbox);
  await r.engine.flush({ reason: "interval" });
  assert.equal(retryTimers(r.timers).length, 1, "a retry was scheduled");
  r.server.mode = "up"; r.clock.t += 60_000;
  retryTimers(r.timers)[0].fn(); // the timer fires
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
  assert.equal(r.server.revision, 2);
});

test("3b. backoff grows with repeated failures and stays bounded", async () => {
  const r = rig(); r.server.mode = "down"; await save(r.outbox);
  const delays = [];
  for (let i = 0; i < 6; i += 1) {
    await r.engine.flush({ reason: "interval", force: true });
    delays.push(retryTimers(r.timers).at(-1).ms);
  }
  assert.ok(delays[1] >= delays[0] && delays.at(-1) <= 30_000 * 1.25 + 1, `delays ${delays}`);
});

/* 4 ------------------------------------------------------------------------------------------------- */
test("4. manual retry clears the backoff of a waiting entry and really sends it", async () => {
  const r = rig(); r.server.mode = "down"; await save(r.outbox);
  await r.engine.flush({ reason: "interval" });
  r.server.mode = "up"; // still inside the backoff window
  assert.equal((await r.engine.flush({ reason: "interval" })).skipped, 1, "normal flush respects the backoff");
  await r.outbox.retryAll(SCOPE);
  const summary = await r.engine.flush({ reason: "manual", force: true });
  assert.equal(summary.done, 1);
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
});

/* 5 ------------------------------------------------------------------------------------------------- */
test("5. dismissing a notice only hides it: entries, status and the queued document are untouched", async () => {
  const r = rig(); r.server.mode = "rejects"; const e = await save(r.outbox);
  await r.engine.flush({ reason: "interval" });
  const entries = await r.outbox.list({ scope: SCOPE });
  const before = JSON.stringify(entries);
  const first = deriveSyncSurface({ entries, online: true, now: r.clock.t });
  assert.equal(first.visible.length, 1);
  const dismissed = new Set([first.visible[0].dismissId]);       // what the Close button does: UI state only
  const after = deriveSyncSurface({ entries, online: true, now: r.clock.t, dismissed });
  assert.equal(after.visible.length, 0);
  assert.equal(after.hidden.length, 1, "still reachable through the status chip");
  assert.equal(JSON.stringify(await r.outbox.list({ scope: SCOPE })), before, "queue unchanged");
  assert.equal((await r.outbox.get(e.key)).status, "failed");
});

/* 6 ------------------------------------------------------------------------------------------------- */
test("6. reload restores the true state: waiting work is invisible, a real failure is shown again", async () => {
  const store = createMemoryStore();
  const first = rig({ store });
  await save(first.outbox);                                                     // queued, healthy
  await first.outbox.recordSave({ scope: SCOPE, diagramId: "d2", name: "Broken", baseRevision: 1, document: doc(el("z")) });
  first.server.mode = "rejects";
  await first.engine.flush({ reason: "interval", force: true });                // both rejected -> failed
  await first.outbox.recordSave({ scope: SCOPE, diagramId: "d3", name: "Healthy", baseRevision: 1, document: doc(el("y")) });

  const second = rig({ store, clock: { t: 99_000 } });                           // "reload": brand-new outbox + engine, same IndexedDB
  const entries = await second.outbox.list({ scope: SCOPE });
  const view = deriveSyncSurface({ entries, online: true, now: 99_000 });
  assert.equal(entries.length, 3, "nothing was lost across the reload");
  assert.equal(view.visible.length, 2, "only the two real failures are shown");
  assert.ok(view.items.find((i) => i.name === "Healthy" && i.phase === "queued"), "healthy pending work is not announced");
  assert.equal(view.syncing, 0);
});

test("6b. an entry that merely exists in the store never becomes a permanent 'Waiting to sync' popup", async () => {
  const r = rig(); const e = await save(r.outbox);
  for (const online of [true, false]) {
    const view = deriveSyncSurface({ entries: [await r.outbox.get(e.key)], online, now: r.clock.t });
    assert.equal(view.visible.length, 0);
    assert.equal(view.hidden.length, 0);
  }
});

/* 7 ------------------------------------------------------------------------------------------------- */
test("7. server saved but the client timed out: the replay recognises its own write (no duplicate, no conflict)", async () => {
  const r = rig(); r.server.loseNextResponse = true; await save(r.outbox);
  const first = await r.engine.flush({ reason: "interval" });
  assert.equal(first.retry, 1, "ambiguous outcome -> kept and retried, never marked saved");
  assert.equal(r.server.revision, 2, "the server did apply it");
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 1);
  r.clock.t += 60_000;
  const second = await r.engine.flush({ reason: "retry" });
  assert.equal(second.done, 1);
  assert.equal(r.server.revision, 2, "applied exactly once: the replay did not write again");
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
});

test("7b. a queued CREATE whose response was lost is replayed idempotently: one document, never two", async () => {
  const r = rig();
  await r.outbox.recordCreate({ scope: SCOPE, clientId: "c-1", projectId: "p1", name: "New one", document: doc(el("q")) });
  r.server.loseNextResponse = true;
  assert.equal((await r.engine.flush({ reason: "interval" })).retry, 1);
  r.clock.t += 60_000;
  assert.equal((await r.engine.flush({ reason: "retry" })).done, 1);
  assert.equal(r.server.creates.size, 1, "exactly one diagram exists");
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
});

/* 8 ------------------------------------------------------------------------------------------------- */
test("8. an editor claim never blocks sync permanently: it expires, and a manual retry ignores it", async () => {
  const r = rig(); await save(r.outbox); r.outbox.touchClaim("d1");
  assert.equal((await r.engine.flush({ reason: "interval" })).skipped, 1, "editor owns it right now");
  r.clock.t += CLAIM_TTL_MS + 1;
  assert.equal((await r.engine.flush({ reason: "interval" })).done, 1, "claim lapsed -> synced in the background");

  const r2 = rig(); await save(r2.outbox); r2.outbox.touchClaim("d1");
  assert.equal((await r2.engine.flush({ reason: "manual", force: true })).done, 1, "force bypasses a claim");
});

/* 9 ------------------------------------------------------------------------------------------------- */
test("9. cross-tab lock: another tab holding it leaves the entry queued, and it syncs once the lock is free", async () => {
  let otherTabHoldsLock = true;
  const lock = (name, fn) => (otherTabHoldsLock ? null : fn());
  const r = rig({ lock }); await save(r.outbox);
  const blocked = await r.engine.flush({ reason: "interval" });
  assert.equal(blocked.skipped, "busy-in-other-tab");
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 1);
  otherTabHoldsLock = false;
  assert.equal((await r.engine.flush({ reason: "interval" })).done, 1);
});

test("9b. a request that never settles cannot wedge the queue or hold the lock: the watchdog frees it", async () => {
  let hangs = true; const healthy = fakeServer();
  const flaky = { saveDiagram: (...args) => (hangs ? new Promise(() => {}) : healthy.saveDiagram(...args)), getDiagram: healthy.getDiagram };
  const r = rig({ server: flaky }); await save(r.outbox);
  const first = r.engine.flush({ reason: "interval" });
  await new Promise((resolve) => setTimeout(resolve, 10));
  r.timers.filter((t) => t.ms === ENTRY_WATCHDOG_MS)[0].fn();                    // watchdog fires
  const summary = await first;
  assert.equal(summary.retry, 1);
  const [entry] = await r.outbox.list({ scope: SCOPE });
  assert.equal(entry.status, "pending");
  assert.match(entry.lastError, /did not answer/);
  // and the engine is free again: a manual retry now really runs
  hangs = false;
  const again = await Promise.race([r.engine.flush({ reason: "manual", force: true }).then(() => "ran"), new Promise((resolve) => setTimeout(() => resolve("hung"), 100))]);
  assert.equal(again, "ran");
});

/* 10 ------------------------------------------------------------------------------------------------ */
test("10. authentication failures are told apart from network failures", async () => {
  const net = rig(); net.server.mode = "down"; await save(net.outbox);
  await net.engine.flush({ reason: "interval" });
  const auth = rig(); auth.server.tokenExpired = true; await save(auth.outbox);
  await auth.engine.flush({ reason: "interval" });
  const [netEntry] = await net.outbox.list({ scope: SCOPE });
  const [authEntry] = await auth.outbox.list({ scope: SCOPE });
  assert.equal(netEntry.status, "pending");
  assert.equal(authEntry.status, "paused");
  const netView = deriveSyncSurface({ entries: [netEntry], online: true, now: net.clock.t });
  const authView = deriveSyncSurface({ entries: [authEntry], online: true, now: auth.clock.t });
  assert.equal(netView.visible.length, 0, "network trouble stays in the background");
  assert.equal(authView.visible[0].phase, "auth");
  assert.match(authView.visible[0].message, /sign in/i);
  // after signing in again the parked entry resumes by itself
  auth.server.tokenExpired = false;
  assert.equal((await auth.engine.flush({ reason: "auth" })).done, 1);
});

test("10b. a long outage while ONLINE is eventually surfaced as 'stalled' (work is safe), never while offline", async () => {
  const r = rig(); r.server.mode = "down"; await save(r.outbox);
  await r.engine.flush({ reason: "interval" });
  const entries = await r.outbox.list({ scope: SCOPE });
  assert.equal(deriveSyncSurface({ entries, online: true, now: r.clock.t + 30_000 }).visible.length, 0);
  const later = deriveSyncSurface({ entries, online: true, now: r.clock.t + 130_000 });
  assert.equal(later.visible[0].phase, "stalled");
  assert.match(later.visible[0].message, /safe on this device/i);
  assert.equal(deriveSyncSurface({ entries, online: false, now: r.clock.t + 130_000 }).visible.length, 0);
});

/* 11 ------------------------------------------------------------------------------------------------ */
test("11. permanent errors stay recoverable: parked with a reason, document kept, retry succeeds once fixed", async () => {
  const r = rig(); r.server.mode = "rejects"; const e = await save(r.outbox);
  await r.engine.flush({ reason: "interval" });
  const parked = await r.outbox.get(e.key);
  assert.equal(parked.status, "failed");
  assert.ok(parked.lastError);
  assert.deepEqual(parked.document, e.document);
  assert.equal((await r.engine.flush({ reason: "interval" })).done ?? 0, 0, "never auto-hammered");
  r.server.mode = "up";
  await r.outbox.retryAll(SCOPE);
  assert.equal((await r.engine.flush({ reason: "manual", force: true })).done, 1);
  assert.equal((await r.outbox.list({ scope: SCOPE })).length, 0);
});

test("11b. THE STUCK-ENTRY BUGS: a storage mismatch and an unexpected local error are visible and recoverable, not silently 'pending'", async () => {
  const mismatch = rig(); mismatch.server.mode = "mismatch"; const m = await save(mismatch.outbox);
  for (let i = 0; i < 3; i += 1) await mismatch.engine.flush({ reason: "manual", force: true });
  const blocked = await mismatch.outbox.get(m.key);
  assert.equal(blocked.status, "blocked");
  assert.match(blocked.lastError, /active storage/);
  assert.equal(deriveSyncSurface({ entries: [blocked], online: true, now: 0 }).visible[0].phase, "blocked");
  mismatch.server.mode = "up"; // user switched back to the right storage -> resumes on its own
  assert.equal((await mismatch.engine.flush({ reason: "target" })).done, 1);

  const bug = rig(); bug.server.saveDiagram = async () => { throw new Error("The selected cloud file did not return a valid Sketchizi document."); };
  const b = await save(bug.outbox);
  await bug.engine.flush({ reason: "interval" });
  assert.equal((await bug.outbox.get(b.key)).status, "failed", "no infinite silent retry loop");
});

/* 12 ------------------------------------------------------------------------------------------------ */
test("12. rapid edits coalesce into one queue entry", async () => {
  const r = rig();
  for (let v = 2; v < 40; v += 1) await save(r.outbox, { document: doc(el("a", v)) });
  const entries = await r.outbox.list({ scope: SCOPE });
  assert.equal(entries.length, 1);
  assert.equal(entries[0].seq, 38);
  assert.equal(entries[0].document.elements[0].version, 39, "the newest edit wins");
  await r.engine.flush({ reason: "interval" });
  assert.equal(r.server.puts, 1, "one request carries all of them");
});

test("12b. a newer edit made while a save is in flight is kept, not acknowledged away", async () => {
  const r = rig(); const first = await save(r.outbox);
  await save(r.outbox, { document: doc(el("a", 9)) });          // typed during the request
  const result = await r.outbox.ack(first.key, first.seq, { revision: 2 });
  assert.equal(result.kept, true);
  assert.equal((await r.outbox.get(first.key)).document.elements[0].version, 9);
});

/* misc invariants ---------------------------------------------------------------------------------- */
test("a failed entry is never deleted by sync, only by an explicit discard", async () => {
  const r = rig(); r.server.mode = "rejects"; const e = await save(r.outbox);
  for (let i = 0; i < 5; i += 1) await r.engine.flush({ reason: "manual", force: true });
  assert.ok(await r.outbox.get(e.key));
});
test("offline: nothing is sent and nothing is surfaced", async () => {
  const r = rig(); r.online.v = false; await save(r.outbox);
  assert.equal((await r.engine.flush({ reason: "interval" })).skipped, "offline");
  assert.equal(r.server.puts, 0);
  assert.equal(deriveSyncSurface({ entries: await r.outbox.list({ scope: SCOPE }), online: false, now: 0 }).visible.length, 0);
});

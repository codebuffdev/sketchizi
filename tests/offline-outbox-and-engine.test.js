import test from "node:test";
import assert from "node:assert/strict";
import { createMemoryStore } from "../src/features/offline/kvStore.js";
import { createOutbox, CLAIM_TTL_MS, entryKey } from "../src/features/offline/outbox.js";
import { createSyncEngine, classifyFailure, ENTRY_WATCHDOG_MS } from "../src/features/offline/syncEngine.js";
import { elementSignatures } from "../src/features/offline/sceneMerge.js";
import { createBaseTracker } from "../src/features/offline/diagramCache.js";

const SCOPE = "cloud#user-1";
const el = (id, version, versionNonce = 1, extra = {}) => ({ id, version, versionNonce, ...extra });
const doc = (...elements) => ({ elements, files: {}, appState: {}, metadata: {}, extensions: {}, format: "excalidraw" });

function setup({ api, online = true, clock = { t: 1_000 }, lock } = {}) {
  const store = createMemoryStore();
  const outbox = createOutbox({ store, now: () => clock.t });
  const events = [];
  const timers = [];
  const baseTracker = createBaseTracker();
  const engine = createSyncEngine({
    outbox, api, getScope: async () => SCOPE, isOnline: () => online, now: () => clock.t, lock, baseTracker,
    emit: (e) => events.push(e), setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimer: () => {},
    random: () => 0, makeId: () => "client-fixed",
  });
  return { store, outbox, engine, events, timers, clock, baseTracker };
}

const httpError = (status, extra = {}) => Object.assign(new Error(`HTTP ${status}`), { status, ...extra });

test("outbox coalesces saves per diagram and keeps the caller's base", async () => {
  const { outbox } = setup({ api: {} });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 4, baseSigs: { a: "1:1" }, document: doc(el("a", 1)) });
  const second = await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 4, document: doc(el("a", 2)) });
  assert.equal((await outbox.list({ scope: SCOPE })).length, 1);
  assert.equal(second.seq, 2);
  assert.equal(second.baseRevision, 4);
  assert.deepEqual(second.baseSigs, { a: "1:1" }); // not overwritten when the caller passes none
});

test("ack removes the entry unless a newer edit arrived meanwhile", async () => {
  const { outbox } = setup({ api: {} });
  const first = await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 2)) });
  const result = await outbox.ack(first.key, first.seq, { revision: 2, baseSigs: { a: "1:1" } });
  assert.equal(result.kept, true);
  const kept = await outbox.get(first.key);
  assert.equal(kept.baseRevision, 2);
  await outbox.ack(first.key, kept.seq, { revision: 3 });
  assert.equal(await outbox.get(first.key), undefined);
});

test("rebase refuses to overwrite a newer edit", async () => {
  const { outbox } = setup({ api: {} });
  const entry = await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 5)) });
  const result = await outbox.rebase(entry.key, { baseRevision: 9, document: doc(el("a", 2)), expectSeq: entry.seq });
  assert.equal(result, null);
  assert.equal((await outbox.get(entry.key)).document.elements[0].version, 5);
});

test("an editor claim keeps the background sync away from that diagram until it expires", async () => {
  const clock = { t: 0 };
  const { outbox } = setup({ api: {}, clock });
  outbox.touchClaim("d1");
  assert.equal(outbox.isClaimed("d1"), true);
  clock.t += CLAIM_TTL_MS + 1;
  assert.equal(outbox.isClaimed("d1"), false);
});

test("a successful replay sends with the base revision and empties the queue", async () => {
  const calls = [];
  const api = { saveDiagram: async (id, rev, body) => { calls.push([id, rev]); return { revision: rev + 1 }; } };
  const { outbox, engine, events, baseTracker } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 7, document: doc(el("a", 1)) });
  const summary = await engine.flush({ reason: "online" });
  assert.deepEqual(calls, [["d1", 7]]);
  assert.equal(summary.done, 1);
  assert.equal((await outbox.list({ scope: SCOPE })).length, 0);
  assert.equal(events[0].type, "synced");
  assert.equal(events[0].revision, 8);
  assert.equal(baseTracker.get("d1").revision, 8);
});

test("network failure keeps the edit, backs off, and retries later", async () => {
  let fail = true;
  const api = { saveDiagram: async (id, rev) => { if (fail) throw new TypeError("Failed to fetch"); return { revision: rev + 1 }; } };
  const { outbox, engine, timers, clock } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  const first = await engine.flush({ reason: "startup" });
  assert.equal(first.retry, 1);
  const [entry] = await outbox.list({ scope: SCOPE });
  assert.equal(entry.status, "pending");
  assert.equal(entry.attempts, 1);
  assert.ok(entry.nextAttemptAt > clock.t);
  assert.equal(timers.filter((t) => t.ms < ENTRY_WATCHDOG_MS).length, 1, "one retry timer is scheduled");
  // Before the backoff elapses a normal flush leaves it alone...
  fail = false;
  assert.equal((await engine.flush({ reason: "interval" })).skipped, 1);
  // ...after it, the entry goes through.
  clock.t = entry.nextAttemptAt + 1;
  assert.equal((await engine.flush({ reason: "retry" })).done, 1);
});

test("nothing is sent while the browser is offline", async () => {
  const api = { saveDiagram: async () => { throw new Error("must not be called"); } };
  const { outbox, engine } = setup({ api, online: false });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  assert.deepEqual(await engine.flush(), { skipped: "offline" });
  assert.equal((await outbox.list({ scope: SCOPE })).length, 1);
});

test("a conflict is merged three-way against the server copy and resent on the new revision", async () => {
  const serverDoc = doc(el("a", 1), el("b", 2), el("c", 1)); // someone edited b and added c
  const sent = [];
  const api = {
    saveDiagram: async (id, rev, body) => { sent.push({ rev, ids: body.elements.map((e) => `${e.id}:${e.version}`).join(",") }); if (rev === 1) throw httpError(409); return { revision: rev + 1 }; },
    getDiagram: async () => ({ id: "d1", revision: 5, document: serverDoc }),
  };
  const { outbox, engine, events } = setup({ api });
  const base = doc(el("a", 1), el("b", 1));
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", projectId: "p1", name: "Plan", baseRevision: 1, baseSigs: elementSignatures(base.elements), document: doc(el("a", 2), el("b", 1)) });
  const summary = await engine.flush({ reason: "online" });
  assert.equal(summary.done, 1);
  assert.deepEqual(sent.map((s) => s.rev), [1, 5]);
  assert.equal(sent[1].ids, "a:2,b:2,c:1"); // my edit of a + their edit of b + their new c
  assert.equal(events[0].merged, true);
  assert.match(events[0].message, /Merged/);
  assert.equal((await outbox.list({ scope: SCOPE })).length, 0);
});

test("when both sides edited the same element the losing version is kept as a conflicted copy", async () => {
  const api = {
    saveDiagram: async (id, rev) => { if (rev === 1) throw httpError(409); return { revision: rev + 1 }; },
    getDiagram: async () => ({ id: "d1", revision: 3, document: doc(el("a", 3, 1, { x: 30 })) }),
    createDiagram: async (body) => ({ id: "new1", ...body }),
  };
  const { outbox, engine, events } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", projectId: "p1", name: "Plan", baseRevision: 1, baseSigs: elementSignatures([el("a", 1)]), document: doc(el("a", 2, 1, { x: 20 })) });
  await engine.flush({ reason: "online" });
  const queued = await outbox.list({ scope: SCOPE, kind: "create" });
  assert.equal(queued.length, 1);
  assert.equal(queued[0].name, "Plan (conflicted copy)");
  assert.equal(queued[0].document.elements[0].version, 2); // my pre-merge version survives
  await engine.flush({ reason: "again" });
  assert.equal((await outbox.list({ scope: SCOPE })).length, 0);
  assert.ok(events.some((e) => e.type === "created" && e.reason === "conflict-copy"));
});

test("the other device's version is the copy when this one is kept, also when the save itself fails, and under a free name", async () => {
  let online = false;
  const created = [], api = {
    saveDiagram: async (id, rev) => { if (rev === 1) throw httpError(409); if (!online) throw httpError(503); return { revision: rev + 1 }; },
    getDiagram: async () => ({ id: "d1", revision: 3, document: doc(el("a", 2, 1, { x: 30 })) }),
    createDiagram: async (body) => { if (body.name === "Plan (conflicted copy)") throw Object.assign(httpError(409), { code: "duplicate_diagram_name" }); created.push(body); return { id: "new1" }; },
  };
  const { outbox, engine } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", projectId: "p1", name: "Plan", baseRevision: 1, baseSigs: elementSignatures([el("a", 1)]), document: doc(el("a", 9, 1, { x: 20 })) });
  await engine.flush({ reason: "online" });
  online = true;
  await engine.flush({ reason: "again", force: true });
  assert.deepEqual(created.map((file) => [file.name, file.document.elements[0].x]), [["Plan (conflicted copy) 2", 30]]);
  assert.equal((await outbox.list({ scope: SCOPE })).length, 0);
});

test("a conflict whose server copy equals ours is our own earlier request: acknowledged, not merged", async () => {
  const mine = doc(el("a", 2));
  const api = {
    saveDiagram: async () => { throw httpError(409); },
    getDiagram: async () => ({ id: "d1", revision: 6, document: mine }),
  };
  const { outbox, engine, events } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 5, document: mine });
  assert.equal((await engine.flush()).done, 1);
  assert.equal(events[0].revision, 6);
  assert.equal(events[0].merged, false);
});

test("failure classes: auth parks the entry, validation errors fail it, gone diagrams keep local work", async () => {
  assert.equal(classifyFailure(httpError(401)), "auth");
  assert.equal(classifyFailure(httpError(409)), "conflict");
  assert.equal(classifyFailure(httpError(413)), "failed");
  assert.equal(classifyFailure(httpError(404)), "gone");
  assert.equal(classifyFailure(httpError(503)), "retry");
  // A refusal because another storage target is active must be visible ("blocked"), never a silent no-op.
  assert.equal(classifyFailure(httpError(423, { code: "storage_target_mismatch" })), "blocked");
  assert.equal(classifyFailure(Object.assign(new Error("stale"), { code: "storage_epoch_changed", status: 0 })), "skip");
  // An unexpected local error (no HTTP status, not a network failure) can never succeed by retrying: park it visibly.
  assert.equal(classifyFailure(new Error("bad payload")), "failed");
  assert.equal(classifyFailure(new TypeError("Failed to fetch")), "retry");

  for (const [status, expected] of [[401, "paused"], [413, "failed"], [404, "failed"]]) {
    const api = { saveDiagram: async () => { throw httpError(status); } };
    const { outbox, engine } = setup({ api });
    await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
    await engine.flush();
    const [entry] = await outbox.list({ scope: SCOPE });
    assert.equal(entry.status, expected, `HTTP ${status}`);
    assert.ok(entry.document, "the person's work is never deleted");
  }
});

test("paused (signed-out) entries resume on the next sign-in", async () => {
  let authed = false;
  const api = { saveDiagram: async (id, rev) => { if (!authed) throw httpError(401); return { revision: rev + 1 }; } };
  const { outbox, engine } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  await engine.flush();
  assert.equal((await outbox.list({ scope: SCOPE }))[0].status, "paused");
  authed = true;
  assert.equal((await engine.flush({ reason: "interval" })).done ?? 0, 0); // an ordinary tick does not retry
  assert.equal((await engine.flush({ reason: "auth" })).done, 1);
});

test("a diagram open in an editor is left to that editor", async () => {
  const api = { saveDiagram: async () => { throw new Error("must not be called"); } };
  const { outbox, engine } = setup({ api });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  outbox.touchClaim("d1");
  assert.equal((await engine.flush()).skipped, 1);
});

test("entries of another account or storage target are never replayed", async () => {
  const api = { saveDiagram: async () => { throw new Error("must not be called"); } };
  const { outbox, engine } = setup({ api });
  await outbox.recordSave({ scope: "cloud#someone-else", diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  const summary = await engine.flush();
  assert.equal(summary.done, 0);
  assert.equal((await outbox.list({ scope: "cloud#someone-else" })).length, 1);
});

test("queued creates carry an idempotency client id; metadata patches merge and replay", async () => {
  const created = [];
  const patched = [];
  const api = {
    createDiagram: async (body) => { created.push(body); return { id: "n1" }; },
    updateDiagram: async (id, patch) => { patched.push([id, patch]); return {}; },
  };
  const { outbox, engine } = setup({ api });
  await outbox.recordCreate({ scope: SCOPE, clientId: "cid-1", projectId: "p1", name: "Offline", document: doc(el("a", 1)) });
  await outbox.recordMeta({ scope: SCOPE, diagramId: "d1", patch: { orderIndex: 2 } });
  await outbox.recordMeta({ scope: SCOPE, diagramId: "d1", patch: { chapterStatus: "done" } });
  await engine.flush();
  assert.equal(created[0].clientId, "cid-1");
  assert.deepEqual(patched, [["d1", { orderIndex: 2, chapterStatus: "done" }]]);
  assert.equal((await outbox.list({ scope: SCOPE })).length, 0);
});

test("when another tab holds the sync lock this tab does nothing", async () => {
  const { outbox, engine } = setup({ api: {}, lock: async () => null });
  await outbox.recordSave({ scope: SCOPE, diagramId: "d1", baseRevision: 1, document: doc(el("a", 1)) });
  assert.deepEqual(await engine.flush(), { skipped: "busy-in-other-tab" });
});

test("entryKey is stable and scope-prefixed", () => {
  assert.ok(entryKey("s", "save", "d").startsWith("s"));
});

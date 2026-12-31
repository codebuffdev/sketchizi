/**
 * Background replay of the outbox.
 *
 * Pure of browser globals: the API, clock, locking and scope lookup are injected, so the
 * whole conflict/retry matrix is covered by unit tests with a fake server.
 *
 * Outcome of one entry:
 *   done      sent; removed from the outbox
 *   retry     network trouble / 5xx / 429: stop this round, back off, keep everything
 *   paused    needs a sign-in: keep, resume after the next successful sign-in
 *   skipped   belongs to another account, an editor owns it right now, or it is waiting out a backoff
 *   blocked   belongs to another storage target than the active one: parked with a reason, resumes when it is active again
 *   failed    refused for good (4xx) or an unexpected local error: parked with a reason, never deleted, retry is manual
 */
import { normalizeCloudDiagramResponse } from "../workspace/cloudDiagramPayload.js";
import { isRetryableSaveError, nextRetryDelayMs } from "../workspace/syncView.js";
import { documentSignatures, mergeScenes, sameDocument, describeMerge } from "./sceneMerge.js";
import { newClientId } from "./outbox.js";

export const MAX_MERGE_ROUNDS = 3;
/** One entry may take this long (token wait + write + conflict reads) before the engine stops waiting for it. */
export const ENTRY_WATCHDOG_MS = 180_000;
/** Reasons that may resume entries parked because the session had expired. */
const RESUME_PAUSED = new Set(["auth", "startup", "online", "visible"]);
/** Reasons that may resume entries parked because another storage target was active. */
const RESUME_BLOCKED = new Set(["target", "startup", "auth"]);

const isConflict = (error) => error?.status === 409 || error?.status === 412 || error?.code === "revision_conflict";
const isUnauthorized = (error) => error?.status === 401 || /unauthori[sz]ed/i.test(String(error?.message || ""));

/** Timeouts, offline, dropped connections and cold-start token waits: the request may simply not have arrived. */
const isNetworkFailure = (error) => error?.code === "workspace_timeout" || error?.code === "byodb_unreachable" || error?.code === "byodb_starting_up"
  || error?.code === "csrf_unavailable" || error?.name === "TimeoutError" || error?.name === "AbortError" || error instanceof TypeError;

/**
 * What a failed request means for the queue.
 * A status-less error that is NOT a network failure is a local/unexpected problem (bad payload, bug). Retrying it
 * automatically can never succeed, so it is parked as "failed" (visible, recoverable by hand) instead of looping silently.
 */
export function classifyFailure(error) {
  if (isConflict(error)) return "conflict";
  if (isUnauthorized(error)) return "auth";
  if (error?.code === "storage_target_mismatch" || error?.status === 423) return "blocked";
  if (error?.code === "storage_epoch_changed") return "skip";
  if (error?.status === 404) return "gone";
  const hasStatus = error?.status !== undefined && error?.status !== null && error?.status !== 0;
  if (!hasStatus && !isNetworkFailure(error)) return "failed";
  if (isRetryableSaveError(error)) return "retry";
  return "failed";
}

const revisionOf = (result, fallback) => {
  const value = result?.revision ?? result?.diagram?.revision ?? result?.version;
  return value === undefined || value === null ? fallback : value;
};

const defaultLock = (name, fn) => fn();

export function createSyncEngine({
  outbox,
  api,
  getScope,
  isOnline = () => true,
  now = () => Date.now(),
  lock = defaultLock,
  merge = mergeScenes,
  baseTracker = null,
  afterFlush = null,
  emit = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
  random = Math.random,
  makeId = newClientId,
} = {}) {
  let flushing = null;
  let retryTimer = null;
  let attemptCounter = 0;
  const state = { running: false, current: "", lastError: "", lastFlushAt: 0, lastResult: null };
  const listeners = new Set();
  const publish = (patch) => { Object.assign(state, patch); for (const l of [...listeners]) { try { l({ ...state }); } catch { /* ignore */ } } };

  const scheduleRetry = (delay = nextRetryDelayMs(attemptCounter++, random)) => {
    if (retryTimer) clearTimer(retryTimer);
    retryTimer = setTimer(() => { retryTimer = null; engine.flush({ reason: "retry" }).catch(() => {}); }, delay);
  };

  async function sendSave(entry) {
    let revision = entry.baseRevision;
    let doc = entry.document;
    let baseSigs = entry.baseSigs;
    let mergedStats = null;
    for (let round = 0; round <= MAX_MERGE_ROUNDS; round += 1) {
      try {
        const result = await api.saveDiagram(entry.diagramId, revision, doc);
        const newRevision = revisionOf(result, typeof revision === "number" ? revision + 1 : revision);
        const sigs = documentSignatures(doc);
        await outbox.ack(entry.key, entry.seq, { revision: newRevision, baseSigs: sigs });
        baseTracker?.note(entry.diagramId, newRevision, doc);
        emit({ type: "synced", diagramId: entry.diagramId, revision: newRevision, document: mergedStats ? doc : null, merged: Boolean(mergedStats), mergeStats: mergedStats, message: mergedStats ? describeMerge(mergedStats) : "" });
        return { outcome: "done" };
      } catch (error) {
        if (!isConflict(error) || round === MAX_MERGE_ROUNDS) throw error;
        const remote = normalizeCloudDiagramResponse(await api.getDiagram(entry.diagramId), entry.diagramId);
        const remoteRevision = remote.diagram.revision ?? remote.diagram.version ?? revision;
        if (sameDocument(remote.document, doc)) {
          // Our own earlier request already landed (timeout after the server applied it).
          await outbox.ack(entry.key, entry.seq, { revision: remoteRevision, baseSigs: documentSignatures(remote.document) });
          baseTracker?.note(entry.diagramId, remoteRevision, remote.document);
          emit({ type: "synced", diagramId: entry.diagramId, revision: remoteRevision, document: null, merged: false, message: "" });
          return { outcome: "done" };
        }
        const result = merge({ local: doc, remote: remote.document, baseSigs });
        mergedStats = result.stats;
        doc = result.document;
        revision = remoteRevision;
        baseSigs = documentSignatures(remote.document);
        // Persist the merge so a crash between rounds cannot lose it.
        const rebased = await outbox.rebase(entry.key, { baseRevision: revision, baseSigs, document: doc, expectSeq: entry.seq });
        if (!rebased) return { outcome: "skipped", reason: "changed while syncing" }; // a newer edit landed; the next round handles it
        entry = { ...entry, seq: rebased.seq };
        // Now, not after the save: the waiting edit is already the merged one, so a later try would find nothing to keep.
        if (result.losing) await queueConflictCopy(entry, result.losing);
      }
    }
    return { outcome: "failed", reason: "The diagram kept changing while syncing." };
  }

  /** Both sides edited the same thing: the version that was not chosen is kept as a separate diagram instead of vanishing. */
  async function queueConflictCopy(entry, losing) {
    if (!entry.projectId) return;
    await outbox.recordCreate({
      scope: entry.scope, clientId: makeId(), projectId: entry.projectId,
      name: `${entry.name || "Diagram"} (conflicted copy)`, format: entry.format, document: losing, reason: "conflict-copy",
    });
  }

  async function sendCreate(entry) {
    let result = null, name = entry.name;
    for (let number = 2; !result; number += 1) {
      try {
        result = await api.createDiagram({ projectId: entry.projectId, name, format: entry.format, document: entry.document, clientId: entry.clientId }) || {};
      } catch (error) {
        // An earlier conflicted copy has the name: this one holds other work, so it gets a number.
        if (error?.code !== "duplicate_diagram_name" || entry.reason !== "conflict-copy" || number > 20) throw error;
        name = `${entry.name} ${number}`;
      }
    }
    await outbox.ack(entry.key, entry.seq);
    emit({ type: "created", clientId: entry.clientId, diagramId: result?.diagram?.id || result?.id || "", name, reason: entry.reason });
    return { outcome: "done" };
  }

  async function sendMeta(entry) {
    await api.updateDiagram(entry.diagramId, entry.patch);
    await outbox.ack(entry.key, entry.seq);
    return { outcome: "done" };
  }

  /** Stops waiting for a request that never settles, so one hung call can neither wedge the queue nor hold the cross-tab lock. */
  function withWatchdog(promise, entry) {
    let timer = null;
    const watchdog = new Promise((resolve) => {
      timer = setTimer(() => resolve({ timedOut: true }), ENTRY_WATCHDOG_MS);
    });
    return Promise.race([promise.then((value) => ({ value })), watchdog]).finally(() => { if (timer) clearTimer(timer); }).then(async (settled) => {
      if (!settled.timedOut) return settled.value;
      promise.catch(() => {}); // a late failure of the abandoned request is irrelevant now
      const message = "The server did not answer in time. Your changes are kept and will be retried.";
      await outbox.markAttempt(entry.key, { error: message, nextAttemptAt: now() + nextRetryDelayMs(entry.attempts || 0, random) });
      return { outcome: "retry", reason: message };
    });
  }

  async function runEntry(entry, { force }) {
    if (entry.kind !== "create" && outbox.isClaimed(entry.diagramId) && !force) return { outcome: "skipped", reason: "open in editor" };
    if (entry.nextAttemptAt > now() && !force) return { outcome: "skipped", reason: "backoff" };
    try {
      if (entry.kind === "save") {
        return await sendSave(entry);
      }
      if (entry.kind === "create") return await sendCreate(entry);
      if (entry.kind === "meta") return await sendMeta(entry);
      return { outcome: "failed", reason: `Unknown entry kind ${entry.kind}` };
    } catch (error) {
      const kind = classifyFailure(error);
      const message = error?.message || "Sync failed.";
      if (kind === "retry") {
        await outbox.markAttempt(entry.key, { error: message, nextAttemptAt: now() + nextRetryDelayMs(entry.attempts || 0, random) });
        return { outcome: "retry", reason: message };
      }
      if (kind === "auth") { await outbox.setStatus(entry.key, "paused", "Sign in to sync this change."); return { outcome: "paused", reason: message }; }
      if (kind === "blocked") { await outbox.setStatus(entry.key, "blocked", message); return { outcome: "blocked", reason: message }; }
      if (kind === "skip") return { outcome: "skipped", reason: message };
      if (kind === "gone") {
        if (entry.kind === "meta") { await outbox.discard(entry.key); return { outcome: "done" }; }
        await outbox.setStatus(entry.key, "failed", "This diagram no longer exists on the server. Your edits are kept on this device.");
        return { outcome: "failed", reason: message };
      }
      await outbox.setStatus(entry.key, "failed", message);
      return { outcome: "failed", reason: message };
    }
  }

  async function runFlush({ force, reason }) {
    const scope = await getScope();
    if (!scope) return { skipped: "no-scope" };
    if (!isOnline()) return { skipped: "offline" };
    publish({ running: true });
    const summary = { done: 0, retry: 0, paused: 0, failed: 0, skipped: 0, blocked: 0 };
    let stop = false;
    try {
      const order = { create: 0, save: 1, meta: 2 };
      const entries = (await outbox.list({ scope }))
        .filter((e) => e.status === "pending" || force
          || (e.status === "paused" && RESUME_PAUSED.has(reason))
          || (e.status === "blocked" && RESUME_BLOCKED.has(reason)))
        .sort((a, b) => (order[a.kind] - order[b.kind]) || (a.createdAt - b.createdAt));
      for (const entry of entries) {
        if (stop) break;
        publish({ current: entry.key });
        const result = await withWatchdog(runEntry(entry, { force }), entry);
        summary[result.outcome] = (summary[result.outcome] || 0) + 1;
        if (result.outcome === "retry" || result.outcome === "paused") stop = true; // the network/session is the problem: the rest would fail the same way
      }
      if (afterFlush && !stop) await afterFlush({ scope, reason });
      if (summary.retry) scheduleRetry();
      else { attemptCounter = 0; }
      publish({ running: false, current: "", lastFlushAt: now(), lastError: "", lastResult: summary });
      return summary;
    } catch (error) {
      publish({ running: false, current: "", lastError: error?.message || "Sync failed.", lastResult: summary });
      scheduleRetry();
      throw error;
    }
  }

  const engine = {
    /** Single-flight within this tab, and exclusive across tabs through `lock`. */
    flush({ reason = "manual", force = false } = {}) {
      if (flushing) return flushing;
      flushing = Promise.resolve(lock("sketchizi-offline-sync", () => runFlush({ force, reason })))
        .then((result) => result ?? { skipped: "busy-in-other-tab" })
        .finally(() => { flushing = null; });
      return flushing;
    },
    state: () => ({ ...state }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    stop() { if (retryTimer) { clearTimer(retryTimer); retryTimer = null; } },
  };
  return engine;
}

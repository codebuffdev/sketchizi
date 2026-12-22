/**
 * Durable outbox of changes that have not reached the server yet.
 *
 * One entry per (scope, diagram) for scene saves, one per (scope, diagram) for
 * metadata patches, one per client id for creates. Entries are coalesced: a new
 * edit replaces the pending document of the same diagram, so the queue never
 * grows with the number of edits, only with the number of diagrams touched.
 *
 * `scope` = storage target + signed-in identity. Entries are never replayed
 * under a different target or account, and are never dropped automatically:
 * a failure marks the entry, it does not delete the person's work.
 */
import { STORES } from "./kvStore.js";

export const SEP = "\u0001";
export const CLAIM_TTL_MS = 20_000;

export const entryKey = (scope, kind, id) => [scope, kind, id].join(SEP);

/** Client-generated id for queued creates: lets the server (or a replay) recognise a repeated request. */
export const newClientId = () => globalThis.crypto?.randomUUID?.()
  ?? `c-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e12).toString(36)}`;

export function createOutbox({ store, now = () => Date.now(), channel = null } = {}) {
  if (!store) throw new Error("createOutbox needs a store.");
  const listeners = new Set();
  const claims = new Map(); // diagramId -> last touch (ms). In memory: a claim only matters while an editor is alive.
  let chain = Promise.resolve();

  const notifyLocal = () => { for (const listener of [...listeners]) { try { listener(); } catch { /* listener bugs must not break sync */ } } };
  const changed = () => { notifyLocal(); try { channel?.post?.({ type: "outbox-changed" }); } catch { /* optional */ } };
  channel?.listen?.(() => notifyLocal());

  /** Serialises read-modify-write so two quick edits can never interleave. */
  const locked = (fn) => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };

  const read = (key) => store.get(STORES.OUTBOX, key);
  const write = (entry) => store.put(STORES.OUTBOX, entry.key, entry);

  async function upsert(key, build) {
    return locked(async () => {
      const existing = await read(key);
      const next = build(existing || null);
      if (!next) return null;
      next.key = key;
      next.updatedAt = now();
      await write(next);
      changed();
      return next;
    });
  }

  return {
    /** Records the latest unsynced scene of a diagram. Base fields come from the caller (it knows what the scene was based on). */
    recordSave({ scope, diagramId, projectId = "", name = "", format = "excalidraw", baseRevision, baseSigs, document }) {
      if (!scope || !diagramId || !document) throw new Error("recordSave needs scope, diagramId and document.");
      return upsert(entryKey(scope, "save", diagramId), (existing) => ({
        scope, kind: "save", diagramId, projectId: projectId || existing?.projectId || "", name: name || existing?.name || "", format,
        baseRevision: baseRevision ?? existing?.baseRevision ?? 0,
        baseSigs: baseSigs !== undefined ? baseSigs : (existing?.baseSigs ?? null),
        document,
        seq: (existing?.seq || 0) + 1,
        createdAt: existing?.createdAt ?? now(),
        editedAt: now(), // unlike updatedAt, not moved by retries and status changes
        // A newer edit resets the retry clock but not "since when has this been failing": that only ends with a real ack.
        failingSince: existing?.failingSince || 0,
        attempts: 0, nextAttemptAt: 0, lastError: existing?.lastError || "", status: "pending",
      }));
    },

    /** Replaces the pending document after a merge: the entry now sits on top of the server revision it was merged with. */
    rebase(key, { baseRevision, baseSigs, document, expectSeq }) {
      // `expectSeq` protects a newer edit that arrived while the merge was running: never overwrite it.
      return upsert(key, (existing) => (existing && (expectSeq === undefined || existing.seq === expectSeq) ? {
        ...existing, baseRevision, baseSigs: baseSigs ?? null, document: document ?? existing.document,
        seq: existing.seq + 1, attempts: 0, nextAttemptAt: 0, lastError: "", status: "pending",
      } : null));
    },

    /** Queues a diagram creation. `clientId` makes the request idempotent so a replay can never duplicate it. */
    recordCreate({ scope, clientId, projectId, name, format = "excalidraw", document, reason = "" }) {
      if (!scope || !clientId || !document) throw new Error("recordCreate needs scope, clientId and document.");
      return upsert(entryKey(scope, "create", clientId), (existing) => ({
        scope, kind: "create", clientId, projectId: projectId || "", name: name || "Untitled", format, document, reason,
        seq: (existing?.seq || 0) + 1, createdAt: existing?.createdAt ?? now(),
        attempts: 0, nextAttemptAt: 0, lastError: "", status: "pending",
      }));
    },

    /** Metadata (rename, chapter order, last-opened ...) merges shallowly; the newest value of each field wins. */
    recordMeta({ scope, diagramId, patch }) {
      if (!scope || !diagramId || !patch || typeof patch !== "object") throw new Error("recordMeta needs scope, diagramId and patch.");
      return upsert(entryKey(scope, "meta", diagramId), (existing) => ({
        scope, kind: "meta", diagramId, patch: { ...(existing?.patch || {}), ...patch },
        seq: (existing?.seq || 0) + 1, createdAt: existing?.createdAt ?? now(),
        attempts: 0, nextAttemptAt: 0, lastError: "", status: "pending",
      }));
    },

    /**
     * Acknowledges a successful send of `seq`. If newer edits arrived while it was in flight, the entry is kept and
     * moves its base to what the server now holds; otherwise it is removed.
     */
    ack(key, seq, { revision, baseSigs } = {}) {
      return locked(async () => {
        const existing = await read(key);
        if (!existing) return { removed: false, kept: false };
        if (existing.seq === seq) {
          await store.delete(STORES.OUTBOX, key);
          changed();
          return { removed: true, kept: false };
        }
        await write({ ...existing, baseRevision: revision ?? existing.baseRevision, baseSigs: baseSigs ?? existing.baseSigs, attempts: 0, nextAttemptAt: 0, lastError: "", failingSince: 0, status: "pending", updatedAt: now() });
        changed();
        return { removed: false, kept: true };
      });
    },

    /**
     * Records a failed attempt. Statuses: "pending" (queued / waiting for its next try), "failed" (refused for good),
     * "paused" (needs a sign-in), "blocked" (belongs to another storage target). Parked entries are never deleted.
     */
    markAttempt(key, { error = "", nextAttemptAt = 0, status = "pending" } = {}) {
      return upsert(key, (existing) => (existing ? {
        ...existing, attempts: (existing.attempts || 0) + 1, lastError: String(error || "").slice(0, 300), nextAttemptAt, status,
        failingSince: existing.failingSince || now(),
      } : null));
    },
    setStatus(key, status, error = "") {
      return upsert(key, (existing) => (existing ? { ...existing, status, lastError: error ? String(error).slice(0, 300) : existing.lastError } : null));
    },
    retry(key) {
      return upsert(key, (existing) => (existing ? { ...existing, status: "pending", attempts: 0, nextAttemptAt: 0 } : null));
    },
    /** Manual "retry": every entry of the scope becomes immediately eligible, including ones sitting in a backoff wait. */
    async retryAll(scope) {
      const entries = await this.list({ scope });
      for (const entry of entries) await this.retry(entry.key);
    },

    discard(key) {
      return locked(async () => { await store.delete(STORES.OUTBOX, key); changed(); });
    },

    get: (key) => read(key),
    getSave: (scope, diagramId) => read(entryKey(scope, "save", diagramId)),

    /** Oldest first. Filter by scope and/or kind. */
    async list({ scope, kind } = {}) {
      const rows = await store.list(STORES.OUTBOX);
      return rows.map((row) => row.value)
        .filter((entry) => entry && (!scope || entry.scope === scope) && (!kind || entry.kind === kind))
        .sort((a, b) => (a.createdAt - b.createdAt) || (a.key < b.key ? -1 : 1));
    },

    async counts(scope) {
      const entries = await this.list({ scope });
      const out = { total: entries.length, pending: 0, failed: 0, paused: 0, blocked: 0 };
      for (const entry of entries) {
        if (entry.status === "failed") out.failed += 1;
        else if (entry.status === "paused") out.paused += 1;
        else if (entry.status === "blocked") out.blocked += 1;
        else out.pending += 1;
      }
      return out;
    },

    /** Removes every entry of a scope (explicit "discard all"). */
    async clearScope(scope) {
      const entries = await this.list({ scope });
      await locked(async () => { for (const entry of entries) await store.delete(STORES.OUTBOX, entry.key); changed(); });
    },

    /* An open editor "claims" its diagram while it is producing saves, so the background sync leaves it alone. */
    touchClaim(diagramId) { if (diagramId) claims.set(String(diagramId), now()); },
    releaseClaim(diagramId) { claims.delete(String(diagramId)); },
    isClaimed(diagramId) {
      const at = claims.get(String(diagramId));
      return at !== undefined && now() - at < CLAIM_TTL_MS;
    },

    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

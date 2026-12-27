/**
 * Browser wiring of the offline layer: one store / outbox / cache per page, the identity
 * (whose data this is) and the helpers the editor hook and workspaceClient call.
 *
 * Deliberately free of network calls at import time and inside getScope(): without a known
 * identity every helper is a transparent pass-through, so code paths that never sign in
 * (tests, signed-out visitors) behave exactly as before.
 */
import { createOfflineStore } from "./kvStore.js";
import { createOutbox, newClientId } from "./outbox.js";
import { createUnloadJournal } from "./unloadJournal.js";
import { getCachedFiles } from "../workspace/binaryFileCache.js";
import { createBaseTracker, createDiagramCache, isOfflineFailure } from "./diagramCache.js";
import { documentSignatures } from "./sceneMerge.js";
import { classifyFailure } from "./syncEngine.js";
import { nextRetryDelayMs } from "../workspace/syncView.js";
import { resolveRemoteTarget } from "../../services/storage/storageTargets.js";

const IDENTITY_KEY = "sketchizi.offline.identity.v1";

const isOnline = () => typeof navigator === "undefined" || navigator.onLine !== false;

function createChannel(name) {
  if (typeof BroadcastChannel !== "function") return null;
  try {
    const bc = new BroadcastChannel(name);
    let handler = null;
    bc.onmessage = (event) => handler?.(event.data);
    bc.unref?.(); // never keep a Node process (tests, SSR) alive just for cross-tab notifications
    return { post: (message) => bc.postMessage(message), listen: (fn) => { handler = fn; } };
  } catch { return null; }
}

/** Exclusive across tabs when the Web Locks API exists; callers get `null` when another tab holds the lock. */
export function withSyncLock(name, fn) {
  const locks = typeof navigator !== "undefined" ? navigator.locks : null;
  if (!locks?.request) return fn();
  return locks.request(name, { ifAvailable: true }, (held) => (held ? fn() : null));
}

function readIdentity() {
  try { return window.localStorage.getItem(IDENTITY_KEY) || null; } catch { return null; }
}
function writeIdentity(value) {
  try { if (value) window.localStorage.setItem(IDENTITY_KEY, value); else window.localStorage.removeItem(IDENTITY_KEY); } catch { /* optional */ }
}

let layer = null;

export function getOfflineLayer() {
  if (!layer) layer = createLayer();
  return layer;
}

function createLayer() {
  const store = createOfflineStore();
  const outbox = createOutbox({ store, channel: createChannel("sketchizi-offline") });
  const now = () => Date.now();
  const baseTracker = createBaseTracker();
  const cache = createDiagramCache({ store, outbox, baseTracker, isOnline });
  const identityState = { value: typeof window === "undefined" ? null : readIdentity() };

  /** storage target + person. null = unknown (signed out / never signed in) -> offline layer stays out of the way. */
  function currentScope() {
    const target = resolveRemoteTarget();
    const identity = identityState.value || (target.kind === "custom" ? "device" : null);
    return identity ? `${target.key}#${identity}` : null;
  }
  const getScope = async () => currentScope();

  const journal = createUnloadJournal({
    outbox,
    // Images left out of the copy: from this device's image cache, else from the last server copy opened here.
    loadFiles: async ({ scope, diagramId }, fileIds) => {
      const server = (await cache.recall(scope, diagramId))?.response;
      const known = (server?.diagram || server)?.document?.files || {};
      const cached = await getCachedFiles(fileIds);
      return Object.fromEntries(fileIds.map((id) => [id, cached[id] || known[id]]).filter(([, file]) => file));
    },
  });

  function setIdentity(value) {
    const next = value ? String(value) : null;
    if (next === identityState.value) return;
    identityState.value = next;
    writeIdentity(next);
  }

  /** Asks the auth backend who is signed in. Offline it keeps the last known identity. */
  async function refreshIdentity() {
    if (!isOnline()) return identityState.value;
    try {
      const { fetchCurrentUser } = await import("../auth/authClient.js");
      const result = await fetchCurrentUser();
      if (result?.authenticated && result.user) {
        setIdentity(result.user.id ?? result.user.email ?? "");
      } else if (result && result.authenticated === false && identityState.value) {
        await onSignedOut();
      }
    } catch { /* offline, or the auth service is asleep: keep what we know */ }
    return identityState.value;
  }

  /** Sign-out: the read cache is wiped. Unsynced edits stay (scoped to the account) until it signs in again. */
  async function onSignedOut() {
    await cache.clearAll().catch(() => {});
    baseTracker.clear();
    setIdentity(null);
  }

  const api = {
    store, outbox, baseTracker, cache, isOnline, getScope, setIdentity, refreshIdentity, onSignedOut,
    engine: null,
    /** Who is signed in, as far as this device knows. Read afresh: another tab may have signed in or out. */
    identity: readIdentity,
    isOfflineFailure,

    readDiagram: async (id, fetchRemote) => {
      await journal.restoreAll();
      return cache.read({ scope: await getScope(), id, fetchRemote });
    },

    /** The page is going away with an edit that is not in the outbox: keep a copy, synchronously. */
    keepForNextPage({ diagramId, projectId, name, format, baseRevision, document }) {
      return journal.put({ scope: currentScope(), diagramId, projectId, name, format, baseRevision, baseSigs: baseTracker.sigsFor(diagramId), document });
    },
    /** The page came back from the browser's back/forward cache and still holds the edit itself. */
    forgetKept(diagramId) { const scope = currentScope(); if (scope) journal.remove(scope, diagramId); },
    /** Queues edits left by closed pages, except for a diagram this page is saving right now. */
    restoreKept: () => journal.restoreAll({ skip: (id) => outbox.isClaimed(id) }),

    /**
     * Metadata writes (rename, chapter order, last-opened) are idempotent merges, so one that failed because the
     * server is unreachable is queued instead of lost. Any other failure (401, 403, 404 ...) is rethrown untouched.
     */
    async queueMeta(diagramId, patch, error) {
      if (!isOfflineFailure(error)) throw error;
      const scope = await getScope();
      if (!scope) throw error;
      await outbox.recordMeta({ scope, diagramId, patch });
      return { id: diagramId, ...patch, queued: true };
    },

    /** Called by the editor right before it sends a save: the edit is durable even if the tab dies mid-request. */
    async recordPendingSave({ diagramId, projectId, name, format, baseRevision, document }) {
      const scope = await getScope();
      if (!scope) return null;
      outbox.touchClaim(diagramId);
      try {
        return await outbox.recordSave({ scope, diagramId, projectId, name, format, baseRevision, baseSigs: baseTracker.sigsFor(diagramId), document });
      } catch { return null; } // a full disk must never block the normal save path
    },

    async acknowledgeSave(entry, { revision, document }) {
      baseTracker.note(entry?.diagramId, revision, document);
      if (!entry) return;
      const result = await outbox.ack(entry.key, entry.seq, { revision, baseSigs: documentSignatures(document) }).catch(() => null);
      // Only a server-confirmed save that left nothing queued counts as "saved".
      if (result?.removed && typeof window !== "undefined") {
        try { window.dispatchEvent(new CustomEvent("sketchizi:sync-saved", { detail: { diagramId: entry.diagramId, source: "editor" } })); } catch { /* optional */ }
      }
    },

    /**
     * The editor's own request for `entry` failed. The edit is already durable; this records WHY so the entry is never
     * left "pending" with no explanation, and parks it only when retrying cannot help.
     */
    async reportSaveFailure(entry, error) {
      if (!entry) return "none";
      const kind = classifyFailure(error);
      const message = error?.message || "Sync failed.";
      try {
        // A newer edit (or the background engine's merge) has replaced this copy: that one reports for itself.
        const current = await outbox.get(entry.key);
        if (!current || current.seq !== entry.seq) return "superseded";
        if (kind === "retry") await outbox.markAttempt(entry.key, { error: message, nextAttemptAt: now() + nextRetryDelayMs(entry.attempts || 0) });
        else if (kind === "auth") await outbox.setStatus(entry.key, "paused", "Sign in to sync this change.");
        else if (kind === "blocked") await outbox.setStatus(entry.key, "blocked", message);
        else if (kind === "gone") await outbox.setStatus(entry.key, "failed", "This diagram no longer exists on the server. Your edits are kept on this device.");
        else if (kind === "failed") await outbox.setStatus(entry.key, "failed", message);
        // "conflict" / "skip": the editor merges or re-sends itself; the entry stays queued.
      } catch { /* bookkeeping must never break the editor */ }
      return kind;
    },

    /**
     * Manual retry: clears every backoff of this scope and runs the engine right now (single-flight, cross-tab safe).
     * Resolves with what happened so the UI can say why a retry did not finish; it never throws.
     */
    async retryNow() {
      const scope = await getScope();
      if (!scope) return { ok: false, reason: "no-scope", summary: null };
      try {
        await outbox.retryAll(scope);
        const summary = api.engine ? await api.engine.flush({ reason: "manual", force: true }) : null;
        const entries = await outbox.list({ scope });
        return { ok: true, summary, remaining: entries.length, entries };
      } catch (error) {
        return { ok: false, reason: error?.message || "Retry failed.", summary: null };
      }
    },

    /** The editor merged locally and now owns the result: the stale queued document must not be replayed over it. */
    async dropPendingSave(entry) { if (entry) await outbox.discard(entry.key).catch(() => {}); },

    async queueConflictCopy({ projectId, name, format, document }) {
      const scope = await getScope();
      if (!scope || !projectId) return null;
      return outbox.recordCreate({ scope, clientId: newClientId(), projectId, name: `${name || "Diagram"} (conflicted copy)`, format, document, reason: "conflict-copy" });
    },
  };
  return api;
}

/** Test helper. */
export function __resetOfflineLayerForTests() { layer = null; }

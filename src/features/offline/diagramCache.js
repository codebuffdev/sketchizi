/**
 * Read-through cache of cloud diagrams (IndexedDB), overlaid with unsynced local edits.
 *
 * Why not the service worker? It must never cache /api/workspace (personal data, shared
 * browsers). This cache is scoped to storage target + signed-in identity and is wiped on sign-out.
 *
 * readDiagram():
 *   online  -> server copy is cached and returned (plus any pending local edits merged on top)
 *   offline -> last cached copy (plus pending local edits)
 * Pending edits always win over what is shown: the person's latest work is what they see.
 */
import { normalizeCloudDiagramResponse } from "../workspace/cloudDiagramPayload.js";
import { STORES } from "./kvStore.js";
import { documentSignatures, mergeScenes } from "./sceneMerge.js";
import { entryKey, newClientId } from "./outbox.js";

export const MAX_CACHED_DIAGRAMS = 60;

/** id -> { revision, sigs }: what this device last knew to be on the server. It is the base of the next merge. */
export function createBaseTracker() {
  const map = new Map();
  return {
    note(diagramId, revision, document) {
      if (!diagramId) return;
      map.set(String(diagramId), { revision, sigs: documentSignatures(document) });
    },
    noteSigs(diagramId, revision, sigs) { if (diagramId) map.set(String(diagramId), { revision, sigs: sigs || null }); },
    get: (diagramId) => map.get(String(diagramId)) || null,
    sigsFor: (diagramId) => map.get(String(diagramId))?.sigs ?? null,
    forget(diagramId) { map.delete(String(diagramId)); },
    clear() { map.clear(); },
  };
}

/** True for failures that mean "the server cannot be reached", never for HTTP answers like 401/403/404/409. */
export function isOfflineFailure(error) {
  if (!error) return false;
  if (error.code === "workspace_timeout" || error.code === "byodb_unreachable" || error.code === "byodb_starting_up") return true;
  if (error.name === "TimeoutError" || error.name === "AbortError" || error instanceof TypeError) return true;
  return [502, 503, 504].includes(error.status);
}

const cacheKey = (scope, id) => `${scope}\u0001${id}`;

export function createDiagramCache({ store, outbox, baseTracker = createBaseTracker(), merge = mergeScenes, now = () => Date.now(), isOnline = () => true } = {}) {
  const indexKey = (scope) => `diagram-index\u0001${scope}`;

  async function touchIndex(scope, id) {
    const current = (await store.get(STORES.META, indexKey(scope))) || [];
    const next = [{ id, cachedAt: now() }, ...current.filter((row) => row.id !== id)];
    const evicted = next.slice(MAX_CACHED_DIAGRAMS);
    await store.put(STORES.META, indexKey(scope), next.slice(0, MAX_CACHED_DIAGRAMS));
    for (const row of evicted) await store.delete(STORES.DIAGRAMS, cacheKey(scope, row.id));
  }

  const api = {
    async remember(scope, id, response) {
      try {
        await store.put(STORES.DIAGRAMS, cacheKey(scope, id), { scope, id, response, cachedAt: now() });
        await touchIndex(scope, id);
      } catch { /* the cache is an optimisation (quota, private mode) */ }
    },
    async recall(scope, id) {
      try { return await store.get(STORES.DIAGRAMS, cacheKey(scope, id)); } catch { return null; }
    },
    async forget(scope, id) { await store.delete(STORES.DIAGRAMS, cacheKey(scope, id)); },
    /** Sign-out: nothing of this account stays readable from the cache. Pending edits are kept (they are the person's unsynced work). */
    async clearScope(scope) {
      const rows = await store.list(STORES.DIAGRAMS);
      for (const row of rows) if (row.value?.scope === scope) await store.delete(STORES.DIAGRAMS, row.key);
      await store.delete(STORES.META, indexKey(scope));
    },
    async clearAll() { await store.clear(STORES.DIAGRAMS); },

    /**
     * @param {{ scope: string|null, id: string, fetchRemote: () => Promise<any> }} input
     * Without a scope (signed out / unknown identity) this is a plain pass-through.
     */
    async read({ scope, id, fetchRemote }) {
      // Who is signed in may not be known yet: nothing is kept on the device, but a merge still needs its starting point.
      if (!scope) return finishPlain({ response: await fetchRemote(), id, fromCache: false, baseTracker });
      const pending = await outbox.getSave(scope, id);
      let response = null;
      let fromCache = false;
      let networkError = null;
      if (isOnline()) {
        try { response = await fetchRemote(); } catch (error) {
          if (!isOfflineFailure(error)) throw error;
          networkError = error;
        }
      }
      if (response) {
        await api.remember(scope, id, response);
      } else {
        const cached = await api.recall(scope, id);
        if (cached) { response = cached.response; fromCache = true; }
        else if (!pending) { if (networkError) throw networkError; throw offlineUnavailable(); }
      }
      return pending ? applyPending({ response, pending, id, fromCache, outbox, baseTracker, merge }) : finishPlain({ response, id, fromCache, baseTracker });
    },
  };
  return api;
}

function offlineUnavailable() {
  const error = new Error("You are offline and this diagram has not been opened on this device yet.");
  error.code = "offline_unavailable";
  return error;
}

function finishPlain({ response, id, fromCache, baseTracker }) {
  try {
    const { diagram, document } = normalizeCloudDiagramResponse(response, id);
    baseTracker.note(diagram.id || id, diagram.revision ?? diagram.version ?? response?.revision ?? 0, document);
  } catch { /* an invalid response is the caller's problem, not the cache's */ }
  return fromCache ? withMark(response, { fromCache: true, pendingChanges: false }) : response;
}

function withMark(response, offline) {
  if (!response || typeof response !== "object") return response;
  return { ...response, offline };
}

async function applyPending({ response, pending, id, fromCache, outbox, baseTracker, merge }) {
  // Nothing from the server at all (offline, never cached): rebuild the record from the queued edit.
  if (!response) {
    baseTracker.noteSigs(id, pending.baseRevision, pending.baseSigs);
    return {
      id, projectId: pending.projectId, name: pending.name || "Untitled", format: pending.format,
      revision: pending.baseRevision, document: pending.document,
      offline: { fromCache: true, pendingChanges: true },
    };
  }
  const remote = normalizeCloudDiagramResponse(response, id);
  const remoteRevision = remote.diagram.revision ?? remote.diagram.version ?? response?.revision ?? 0;
  const base = { ...remote.diagram };
  const mark = { fromCache, pendingChanges: true };

  if (fromCache || remoteRevision === pending.baseRevision) {
    // The server has not moved since the queued edit was based on it: show the local edits on the same revision.
    baseTracker.noteSigs(id, pending.baseRevision, pending.baseSigs ?? documentSignatures(remote.document));
    return { ...base, document: pending.document, revision: pending.baseRevision, offline: mark };
  }
  // The server moved while edits were waiting: merge now, and queue the merged result on top of the new revision.
  const merged = merge({ local: pending.document, remote: remote.document, baseSigs: pending.baseSigs });
  await outbox.rebase(pending.key, { baseRevision: remoteRevision, baseSigs: documentSignatures(remote.document), document: merged.document, expectSeq: pending.seq });
  if (merged.contestedIds.length && pending.projectId) {
    // Both sides edited the same elements: keep the losing version as a separate diagram instead of dropping it.
    await outbox.recordCreate({ scope: pending.scope, clientId: newClientId(), projectId: pending.projectId, name: `${pending.name || remote.name} (conflicted copy)`, format: pending.format, document: pending.document, reason: "conflict-copy" });
  }
  baseTracker.note(id, remoteRevision, remote.document);
  return { ...base, document: merged.document, revision: remoteRevision, offline: { ...mark, merged: true, mergeStats: merged.stats } };
}

export { entryKey };

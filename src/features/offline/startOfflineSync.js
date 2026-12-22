/**
 * Starts the background sync once per page: outbox replay + conflict-safe task sync.
 *
 * Triggers: startup, coming back online, tab becoming visible, sign-in, a periodic tick while work is
 * waiting, and the engine's own backoff timer. Cross-tab: only one tab replays at a time (Web Locks).
 */
import { workspaceTransport } from "../workspace/workspaceClient.js";
import { createSyncEngine } from "./syncEngine.js";
import { getOfflineLayer, withSyncLock } from "./runtime.js";
import { syncTasks } from "./taskSync.js";
import { CustomPostgresAdapter, LocalBrowserAdapter } from "../../services/storage/storageAdapter.js";
import { getActiveStorageMode, STORAGE_MODES } from "../../services/storage/storageTargets.js";
import { TASK_STORAGE_KEY, taskStore } from "../tasks/taskStore.js";

const TICK_MS = 30_000;
const TASK_BASE_KEY = "sketchizi.tasks.syncBase.v1";

const taskBaseStore = {
  async get() { try { return JSON.parse(window.localStorage.getItem(TASK_BASE_KEY) || "null"); } catch { return null; } },
  async set(value) { try { window.localStorage.setItem(TASK_BASE_KEY, JSON.stringify(value)); } catch { /* optional */ } },
};

const localTasks = {
  load: async () => {
    const stored = await LocalBrowserAdapter.listTasks();
    return { tasks: stored?.tasks || [], edges: stored?.edges || [] };
  },
  // The task store persists more than tasks/edges (timer, prefs, meta): only those two keys are replaced.
  save: async (payload) => {
    let stored = {};
    try { stored = JSON.parse(window.localStorage.getItem(TASK_STORAGE_KEY) || "{}") || {}; } catch { stored = {}; }
    await LocalBrowserAdapter.saveTasks({ ...stored, tasks: payload.tasks, edges: payload.edges });
    try { taskStore.actions.rehydrate(); } catch { /* store not ready */ }
  },
};

async function tasksJob() {
  if (getActiveStorageMode() !== STORAGE_MODES.CUSTOM) return null; // only Custom Postgres keeps tasks remotely
  return syncTasks({
    remote: { load: () => CustomPostgresAdapter.listTasks(), save: (payload) => CustomPostgresAdapter.saveTasks(payload) },
    local: localTasks,
    baseStore: taskBaseStore,
  });
}

let started = null;

export function startOfflineSync() {
  if (started || typeof window === "undefined") return started;
  const layer = getOfflineLayer();
  const engine = createSyncEngine({
    outbox: layer.outbox,
    api: workspaceTransport,
    getScope: layer.getScope,
    isOnline: layer.isOnline,
    lock: withSyncLock,
    baseTracker: layer.baseTracker,
    afterFlush: async () => { await tasksJob().catch(() => {}); },
    emit: (detail) => window.dispatchEvent(new CustomEvent("sketchizi:offline-sync", { detail })),
  });
  layer.engine = engine;

  const kick = (reason, force = false) => { layer.restoreKept().then(() => engine.flush({ reason, force })).catch(() => {}); };
  const refreshThenKick = (reason) => { layer.refreshIdentity().finally(() => kick(reason)); };

  window.addEventListener("online", () => refreshThenKick("online"));
  window.addEventListener("sketchizi:auth-changed", () => refreshThenKick("auth"));
  window.addEventListener("sketchizi:storage-mode-changed", () => kick("target"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") kick("visible"); });
  window.addEventListener("sketchizi:offline-retry", () => kick("manual", true));
  // Another tab edited tasks: the next tick merges them. Same-tab edits are picked up by the tick too.
  window.addEventListener("storage", (event) => { if (event.key === TASK_STORAGE_KEY) kick("tasks"); });
  window.setInterval(() => { if (layer.isOnline()) kick("interval"); }, TICK_MS);
  window.setTimeout(() => refreshThenKick("startup"), 1200);

  started = engine;
  return engine;
}

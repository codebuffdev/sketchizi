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
import { CustomPostgresAdapter } from "../../services/storage/storageAdapter.js";
import { getActiveStorageMode, resolveRemoteTarget, STORAGE_MODES } from "../../services/storage/storageTargets.js";
import { TASK_STORAGE_KEY, taskStore } from "../tasks/taskStore.js";
import { taskCloud } from "../tasks/taskCloud.js";

const TICK_MS = 30_000;
const TASK_BASE_KEY = "sketchizi.tasks.syncBase.v2";

/** What was last in step with ONE database. With another database it would read as "everything was deleted there". */
const taskBaseStore = (target) => ({
  async get() {
    try { const kept = JSON.parse(window.localStorage.getItem(TASK_BASE_KEY) || "null"); return kept?.target === target ? kept.base : null; } catch { return null; }
  },
  async set(base) { try { window.localStorage.setItem(TASK_BASE_KEY, JSON.stringify({ target, base })); } catch { /* optional */ } },
});

const localTasks = {
  load: async () => { const { tasks, edges } = taskStore.getState(); return { tasks, edges }; },
  save: async (payload) => taskStore.actions.applyList(payload),
};

async function tasksJob() {
  if (getActiveStorageMode() !== STORAGE_MODES.CUSTOM) return null; // on an account, taskCloud.js keeps them
  const target = resolveRemoteTarget().key;
  return syncTasks({
    remote: { load: () => CustomPostgresAdapter.listTasks(), save: (payload) => CustomPostgresAdapter.saveTasks(payload) },
    local: localTasks,
    baseStore: taskBaseStore(target),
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
  const refreshThenKick = (reason) => { layer.refreshIdentity().finally(() => { kick(reason); taskCloud.check(); }); };

  window.addEventListener("online", () => refreshThenKick("online"));
  window.addEventListener("sketchizi:auth-changed", () => refreshThenKick("auth"));
  window.addEventListener("sketchizi:storage-mode-changed", () => { kick("target"); taskCloud.check(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { kick("visible"); taskCloud.check(); } else taskCloud.saveNow(); });
  // Two windows side by side are both visible: coming to this one after signing in in the other counts as well.
  window.addEventListener("focus", () => kick("visible"));
  window.addEventListener("sketchizi:offline-retry", () => { kick("manual", true); taskCloud.check(); });
  // Another tab edited tasks: the next tick merges them. Same-tab edits are picked up by the tick too.
  window.addEventListener("storage", (event) => { if (event.key === TASK_STORAGE_KEY) kick("tasks"); });
  window.setInterval(() => { if (layer.isOnline()) kick("interval"); }, TICK_MS);
  window.setTimeout(() => refreshThenKick("startup"), 1200);

  started = engine;
  return engine;
}

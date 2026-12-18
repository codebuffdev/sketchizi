/**
 * One place that turns the raw cloud/Postgres save state into what the header pill shows.
 * Pure and dependency-free so every label is unit-tested (tests/sync-view.test.js).
 *
 * tone: "saved" | "busy" | "offline" | "error" | "neutral"
 */

/** Errors worth retrying automatically: no HTTP status (offline/timeout/tunnel down), 5xx, 408 or 429. */
export function isRetryableSaveError(error) {
  if (!error) return false;
  if (error.code === "workspace_timeout" || error.code === "byodb_unreachable" || error.code === "byodb_starting_up") return true;
  if (error.name === "TimeoutError" || error.name === "AbortError" || error instanceof TypeError) return true;
  const status = error.status;
  if (status === undefined || status === null) return true;
  return status >= 500 || status === 408 || status === 429;
}

/** 2s, 4s, 8s, 16s, then 30s, with up to 25% jitter. `random` is injectable for tests. */
export function nextRetryDelayMs(attempt, random = Math.random) {
  const base = Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt));
  return Math.round(base * (1 + random() * 0.25));
}

export function getDbSyncView({ saveState = "inactive", online = true, retryable = false, retryInSec = null, pendingChanges = 0, target = "postgres" } = {}) {
  const view = postgresSyncView({ saveState, online, retryable, retryInSec, pendingChanges });
  if (target !== "cloud") return view;
  // Same states for the Cloud Workspace, worded for it.
  const cloud = {
    loading: { title: "Loading from your Cloud Workspace" },
    saving: { title: "Saving to your Cloud Workspace" },
    saved: { label: "Saved · Cloud", title: "Changes are auto-saved to your Cloud Workspace. Click to save now." },
    offline: { title: "Cannot reach the Cloud Workspace. Your edits stay in this browser and will sync when it is back. Click to retry now." },
    idle: { label: "Cloud", title: "Synced with your Cloud Workspace" },
  }[view.key];
  return cloud ? { ...view, ...cloud } : view;
}

function postgresSyncView({ saveState, online, retryable, retryInSec, pendingChanges }) {
  switch (saveState) {
    case "loading":
      return { key: "loading", label: "Syncing…", tone: "busy", disabled: true, action: "none", title: "Loading from your Postgres database" };
    case "pending":
    case "saving":
      return { key: "saving", label: "Saving…", tone: "busy", disabled: true, action: "none", title: "Saving to your Postgres database" };
    case "saved":
      return { key: "saved", label: "Saved · Postgres", tone: "saved", disabled: false, action: "save", title: "Changes are auto-saved to your Postgres database. Click to save now." };
    case "conflict":
      return { key: "conflict", label: "Conflict", tone: "error", disabled: false, action: "resolve", title: "This canvas changed in another session. Click to choose how to resolve it." };
    case "error": {
      if (!online || retryable) {
        const label = retryInSec ? `Offline · retry ${retryInSec}s` : pendingChanges > 0 ? `Offline · ${pendingChanges} waiting` : "Offline · retrying";
        return { key: "offline", label, tone: "offline", disabled: false, action: "retry", title: "Cannot reach your database (tunnel or container down?). Your edits stay in this browser and will sync when it is back. Click to retry now." };
      }
      return { key: "error", label: "Save failed", tone: "error", disabled: false, action: "retry", title: "The save was rejected. Click to retry." };
    }
    default:
      return { key: "idle", label: "Postgres", tone: "neutral", disabled: false, action: "save", title: "Connected to your Postgres database" };
  }
}

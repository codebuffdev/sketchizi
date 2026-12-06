import { STORAGE_MODES, getActiveStorageMode, setTargetHealth } from "./storageTargets.js";
import { CustomPostgresAdapter } from "./storageAdapter.js";
import { workspaceClient, isWorkspaceUnauthorized } from "../../features/workspace/workspaceClient.js";

// Raw network failures ("Failed to fetch") say nothing useful; HTTP errors from the backend already carry a clear message.
const isNetworkFailure = (error) => error instanceof TypeError || error?.name === "TimeoutError" || error?.name === "AbortError" || error?.code === "workspace_timeout";
const describe = (error, fallback) => (!error || isNetworkFailure(error) ? fallback : String(error.message || fallback));

/**
 * Read-only availability probe for a storage target. It never writes, never bootstraps a schema, never creates
 * a workspace and never falls back to another target: it only records "connected" or "unavailable".
 */
export async function checkStorageTargetHealth(mode = getActiveStorageMode()) {
  setTargetHealth(mode, { status: "checking", error: "" });
  try {
    if (mode === STORAGE_MODES.CUSTOM) {
      await CustomPostgresAdapter.healthCheck();
    } else if (mode === STORAGE_MODES.CLOUD) {
      try {
        await workspaceClient.getLimits();
      } catch (error) {
        // Signed out is still "reachable": the sign-in flow handles it. Only a failure to reach the service counts.
        if (!isWorkspaceUnauthorized(error)) throw error;
      }
    } else if (typeof indexedDB === "undefined") {
      throw new Error("IndexedDB is not available in this browser.");
    }
    setTargetHealth(mode, { status: "connected", error: "" });
    return { ok: true };
  } catch (error) {
    const message = describe(error, mode === STORAGE_MODES.CUSTOM
      ? "Could not reach your Custom Postgres. If you use the local sidecar, check that `docker compose up -d` is running."
      : mode === STORAGE_MODES.CLOUD
        ? "Could not reach Cloud Workspace. Check your connection; the service may still be waking up."
        : "Could not reach this storage target.");
    setTargetHealth(mode, { status: "unavailable", error: message });
    return { ok: false, error: message };
  }
}

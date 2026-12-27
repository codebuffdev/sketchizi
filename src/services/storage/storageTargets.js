/**
 * Storage target store: the single source of truth for WHICH storage target is active.
 *
 * Three targets exist; only one is active at a time:
 *   local_browser   - This Device (IndexedDB)
 *   neon_cloud      - Cloud (hosted backend, Neon)
 *   custom_postgres - Custom Postgres (local sidecar or external database)
 *
 * Switching the active target ONLY changes where Sketchizi reads and saves from now on. It never copies,
 * moves, clears or deletes data in any target. Migration is a separate, explicit user action.
 *
 * Network routing note: `local_browser` and `neon_cloud` have always shared the same remote route (Cloud), so
 * Cloud-bound canvases keep syncing while This Device is selected. Only `custom_postgres` reroutes.
 *
 * This module has no imports on purpose (workspaceClient, storageAdapter and the UI all depend on it).
 */

export const STORAGE_MODE_KEY = "sketchizi_storage_mode";
export const CUSTOM_BACKEND_URL_KEY = "sketchizi_custom_backend_url";
export const CUSTOM_DB_CONFIG_KEY = "sketchizi_custom_db_config";
export const STORAGE_TARGET_EVENT = "sketchizi:storage-mode-changed";

export const STORAGE_MODES = Object.freeze({
  LOCAL: "local_browser",
  CLOUD: "neon_cloud",
  CUSTOM: "custom_postgres",
});

/** Provider key stamped on Cloud-bound canvases. Unstamped legacy canvases are treated as this one. */
export const CLOUD_PROVIDER_KEY = "neon_cloud";

const VALID_MODES = new Set(Object.values(STORAGE_MODES));

// Preferences live in localStorage; an in-memory copy is used only where localStorage is unavailable.
const memory = new Map();

function readPref(key) {
  if (memory.has(key)) return memory.get(key);
  try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
}

function writePref(key, value) {
  try {
    if (globalThis.localStorage) { globalThis.localStorage.setItem(key, value); memory.delete(key); return; }
  } catch { /* fall through to memory */ }
  memory.set(key, value);
}

function removePref(key) {
  memory.delete(key);
  try { globalThis.localStorage?.removeItem(key); } catch { /* ignore */ }
}

let epoch = 0;
let version = 0;
const listeners = new Set();
const healthByMode = new Map();

function notify(detail = {}) {
  version += 1;
  listeners.forEach((listener) => { try { listener(); } catch { /* a bad listener must not break others */ } });
  try {
    if (typeof globalThis.window?.dispatchEvent === "function" && typeof CustomEvent === "function") {
      globalThis.window.dispatchEvent(new CustomEvent(STORAGE_TARGET_EVENT, { detail: { mode: getActiveStorageMode(), epoch, ...detail } }));
    }
  } catch { /* ignore */ }
}

export function getActiveStorageMode() {
  const mode = readPref(STORAGE_MODE_KEY);
  return VALID_MODES.has(mode) ? mode : STORAGE_MODES.LOCAL;
}

/** True when the person picked This Device. It is also what an untouched setting means, but that is not a choice. */
export const isDeviceOnlyChosen = () => readPref(STORAGE_MODE_KEY) === STORAGE_MODES.LOCAL;

/** Increments every time the active target (or the Custom Postgres connection) changes. */
export function getStorageEpoch() { return epoch; }

/** Bumps whenever the mode, connection or any health status changes (for useSyncExternalStore). */
export function getStorageStoreVersion() { return version; }

export function subscribeStorageTarget(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Changes the active target. No data is touched. Prefer `switchStorageTarget`, which first lets pending writes
 * settle so they finish against the target they were started for.
 */
export function setActiveStorageMode(mode) {
  if (!VALID_MODES.has(mode)) return false;
  const changed = mode !== getActiveStorageMode();
  writePref(STORAGE_MODE_KEY, mode);
  if (changed) epoch += 1;
  notify();
  return changed;
}

export function getCustomBackendConfig() {
  return {
    url: String(readPref(CUSTOM_BACKEND_URL_KEY) || "").trim().replace(/\/+$/, ""),
    dbUri: String(readPref(CUSTOM_DB_CONFIG_KEY) || "").trim(),
  };
}

/** Saves the Custom Postgres connection. Never changes which target is active. */
export function saveCustomBackendConfig({ url = "", dbUri = "" } = {}) {
  const before = getCustomBackendConfig();
  const cleanUrl = String(url || "").trim().replace(/\/+$/, "");
  const cleanUri = String(dbUri || "").trim();
  if (cleanUrl) writePref(CUSTOM_BACKEND_URL_KEY, cleanUrl); else removePref(CUSTOM_BACKEND_URL_KEY);
  if (cleanUri) writePref(CUSTOM_DB_CONFIG_KEY, cleanUri); else removePref(CUSTOM_DB_CONFIG_KEY);
  if (before.url !== cleanUrl || before.dbUri !== cleanUri) {
    if (getActiveStorageMode() === STORAGE_MODES.CUSTOM) epoch += 1;
    healthByMode.delete(STORAGE_MODES.CUSTOM);
    notify();
  }
}

export function hasCustomBackendConfig() {
  const { url, dbUri } = getCustomBackendConfig();
  return Boolean(url || dbUri);
}

/** host:port/database of a postgres URI, without credentials, so the key never embeds a password. */
function describeDatabase(dbUri) {
  const match = /^postgres(?:ql)?:\/\/(?:[^@/]*@)?([^/?#]+)(\/[^?#]*)?/i.exec(String(dbUri || "").trim());
  return match ? `${match[1].toLowerCase()}${match[2] || ""}` : "";
}

export function customProviderKey(url, dbUri) {
  const endpoint = String(url || "").trim().replace(/\/+$/, "").toLowerCase() || "hosted";
  return `${STORAGE_MODES.CUSTOM}:${endpoint}|${describeDatabase(dbUri) || "default"}`;
}

/**
 * The remote route requests use RIGHT NOW. Callers snapshot this once per request, so a request keeps its
 * target even if the user switches while it is in flight.
 */
export function resolveRemoteTarget() {
  const mode = getActiveStorageMode();
  if (mode === STORAGE_MODES.CUSTOM) {
    const { url, dbUri } = getCustomBackendConfig();
    return { kind: "custom", mode, key: customProviderKey(url, dbUri), url, dbUri, epoch };
  }
  return { kind: "cloud", mode, key: CLOUD_PROVIDER_KEY, url: "", dbUri: "", epoch };
}

export function providerLabel(key) {
  return String(key || "").startsWith(STORAGE_MODES.CUSTOM) ? "Custom Postgres" : "Saved Files";
}

/* ---------------------------- health (in memory only) ---------------------------- */

/** status: "unknown" | "checking" | "connected" | "unavailable" */
export function getTargetHealth(mode) {
  return healthByMode.get(mode) || { status: "unknown", error: "", checkedAt: 0 };
}

export function setTargetHealth(mode, patch) {
  healthByMode.set(mode, { ...getTargetHealth(mode), ...patch, checkedAt: Date.now() });
  notify();
}

/* ------------------------------- pending writes ------------------------------- */

const pendingWrites = new Set();

/** Registers an in-flight write so a switch can let it settle. Never alters the promise's outcome. */
export function trackPendingWrite(promise) {
  pendingWrites.add(promise);
  const done = () => pendingWrites.delete(promise);
  promise.then(done, done);
  return promise;
}

export function getPendingWriteCount() { return pendingWrites.size; }

/** Resolves when in-flight writes settle, or after `timeoutMs`. Never rejects. */
export async function waitForPendingWrites(timeoutMs = 8000) {
  if (!pendingWrites.size) return true;
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); });
  const settled = Promise.allSettled([...pendingWrites]).then(() => true);
  try { return await Promise.race([settled, timeout]); } finally { clearTimeout(timer); }
}

/**
 * Safe switch: lets writes already in flight finish against the target they were issued for, then changes the
 * active target. Unsent edits stay in their canvas (IndexedDB) and are never redirected to the new target.
 */
export async function switchStorageTarget(mode, { timeoutMs = 8000 } = {}) {
  if (!VALID_MODES.has(mode)) return { switched: false, settled: true };
  const settled = await waitForPendingWrites(timeoutMs);
  const switched = setActiveStorageMode(mode);
  return { switched, settled };
}

/* ------------------------ cross-browser-tab synchronisation ------------------------ */

if (typeof globalThis.window?.addEventListener === "function") {
  globalThis.window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_MODE_KEY || event.key === CUSTOM_BACKEND_URL_KEY || event.key === CUSTOM_DB_CONFIG_KEY) {
      epoch += 1;
      notify();
    }
  });
}

/** Test helper: forget in-memory state. Never touches persisted preferences. */
export function __resetStorageTargetsForTests() {
  memory.clear();
  healthByMode.clear();
  pendingWrites.clear();
  epoch = 0;
  version += 1;
}

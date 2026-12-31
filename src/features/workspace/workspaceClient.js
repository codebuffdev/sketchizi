const PREFIX = "/api/workspace";
import { clearCsrfTokenCache, getCsrfHeaders, isCsrfRejection } from "../auth/csrfClient.js";
import { describeDiagramLimitError } from "./diagramLimit.js";
import { CLOUD_PROVIDER_KEY, STORAGE_MODES, getStorageEpoch, getTargetHealth, resolveRemoteTarget, setTargetHealth, trackPendingWrite } from "../../services/storage/storageTargets.js";
import { StorageEpochChangedError, assertOwnedBy, parseWorkspacePath, registerResponseOwners } from "./diagramOwnership.js";
import { getOfflineLayer } from "../offline/runtime.js";
import { compressBody, compressedUploads } from "./compressedUpload.js";

const REQUEST_TIMEOUT_MS = 12000;
const DRAWING_WRITE_TIMEOUT_MS = 75000;
// A server from before the short lists (a sidecar) still sends every document with its images: that takes far longer.
const PROJECT_FILES_TIMEOUT_MS = 50000;
const TASKS_WRITE_TIMEOUT_MS = 20000;

/**
 * A free Render backend can need 30-60 s to wake. The shared token request gives up after ~25 s, so a cloud
 * save issued right after the backend slept used to fail with "Could not obtain a security token". For writes
 * only, keep asking for the token until this budget runs out. Exposed (and tunable) so tests stay fast.
 */
export const workspaceColdStart = { budgetMs: 75_000, retryDelayMs: 3_000 };

/** A token failure worth waiting out: no HTTP status (timeout/offline), 5xx, or 429. Other 4xx are final. */
function isTransientTokenFailure(error) {
  if (error?.code !== "csrf_unavailable") return false;
  const status = error.cause?.status;
  return !status || status >= 500 || status === 429;
}

async function getWriteCsrfHeaders(force) {
  const deadline = Date.now() + workspaceColdStart.budgetMs;
  let forceToken = force;
  for (;;) {
    try {
      return await getCsrfHeaders({ force: forceToken });
    } catch (error) {
      if (!isTransientTokenFailure(error) || Date.now() + workspaceColdStart.retryDelayMs >= deadline) throw error;
      forceToken = true;
      await new Promise((resolve) => setTimeout(resolve, workspaceColdStart.retryDelayMs));
    }
  }
}

function timeoutSignal(timeout = REQUEST_TIMEOUT_MS) {
  return AbortSignal.timeout(timeout);
}

// Cloud keeps the original key (existing snapshots stay valid). Every other provider gets its own key, so a
// project list from one storage target can never be shown, or written back, under another.
const CACHE_KEY = "sketchizi.workspace.cache.v1";
const cacheKeyFor = (providerKey) => (!providerKey || providerKey === CLOUD_PROVIDER_KEY ? CACHE_KEY : `${CACHE_KEY}:${providerKey}`);
const activeCacheKey = () => cacheKeyFor(resolveRemoteTarget().key);

function requestFailure(error, fallback) {
  if (error?.name === "TimeoutError" || error?.name === "AbortError") {
    const timeoutError = new Error("The Saved Files request timed out. Check your connection and whether the diagram appeared in Saved Files before trying again.");
    timeoutError.code = "workspace_timeout";
    return timeoutError;
  }
  return error instanceof Error ? error : new Error(fallback);
}

/**
 * A browser-level fetch failure ("Failed to fetch") reaches here for a stopped sidecar, a wrong URL, a blocked
 * CORS preflight or a dropped connection, and the browser reports all of them identically. The raw message tells
 * the person nothing, so it is replaced with what to check. The error stays a TypeError, and gets the
 * `byodb_unreachable` code the retry classifiers already look for, so saves keep retrying instead of failing.
 */
function unreachableCustomTarget(error, target) {
  if (error?.code === "workspace_timeout") return error;
  const where = target.url || "the hosted Postgres proxy";
  const origin = typeof window !== "undefined" ? window.location?.origin : "";
  const failure = new TypeError(
    `Could not reach ${where}. Check that the sidecar is running and that its CORS settings allow ${origin || "this page's origin"}. If it is running, Chrome/Edge may be blocking this site from reaching localhost: allow "Apps on device" (Local network access) in Site settings, then reload.`,
  );
  failure.code = "byodb_unreachable";
  failure.cause = error;
  return failure;
}

/** True when the sidecar answers a plain GET (any HTTP status), i.e. it is running and reachable from this page. */
async function sidecarAnswers(baseUrl) {
  try {
    await fetch(`${baseUrl}/api/health/db`, { method: "GET", cache: "no-store", credentials: "omit", signal: timeoutSignal(4000) });
    return true;
  } catch { return false; }
}

/** Records reachability only when it changes, so the header pill reflects real requests without extra re-renders. */
function noteCustomHealth(status, error = "") {
  if (getTargetHealth(STORAGE_MODES.CUSTOM).status === status) return;
  setTargetHealth(STORAGE_MODES.CUSTOM, { status, error });
}

/** True for timeouts and offline failures, never for HTTP errors. */
export function isWorkspaceTimeout(error) {
  return error?.code === "workspace_timeout" || error?.name === "TimeoutError" || error?.name === "AbortError" || error instanceof TypeError;
}

/** True for a signed-out / expired session (HTTP 401). */
export function isWorkspaceUnauthorized(error) {
  return error?.status === 401 || /unauthori[sz]ed/i.test(String(error?.message || ""));
}

/**
 * Stale-while-revalidate snapshot: { projects, chapters: { [projectId]: rows[] }, savedAt }.
 * Storage can be blocked or full, so every access is guarded.
 */
export function readWorkspaceCache(providerKey) {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(providerKey ? cacheKeyFor(providerKey) : activeCacheKey()) || "null");
    if (parsed && Array.isArray(parsed.projects)) {
      return { projects: parsed.projects, chapters: parsed.chapters && typeof parsed.chapters === "object" ? parsed.chapters : {}, savedAt: parsed.savedAt || 0 };
    }
  } catch { /* Missing or corrupt cache. */ }
  return { projects: [], chapters: {}, savedAt: 0 };
}

/** The snapshot is a file list: whole documents (with images) would overflow localStorage and lose the snapshot entirely. */
const withoutDocuments = (chapters) => Object.fromEntries(Object.entries(chapters).map(([projectId, rows]) => [
  projectId, Array.isArray(rows) ? rows.map(({ document: _document, outline: _outline, ...row }) => row) : rows,
]));

/** `providerKey` pins the write to the provider the data came from (capture it BEFORE awaiting a request). */
export function writeWorkspaceCache(patch, providerKey) {
  try {
    const key = providerKey ? cacheKeyFor(providerKey) : activeCacheKey();
    const current = readWorkspaceCache(providerKey || resolveRemoteTarget().key);
    const next = {
      projects: patch.projects || current.projects,
      chapters: patch.chapters ? { ...current.chapters, ...withoutDocuments(patch.chapters) } : current.chapters,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch { /* Quota or privacy mode: the cache is optional. */ }
}

/** Clears only the given (default: active) provider's snapshot; other providers' snapshots are untouched. */
export function clearWorkspaceCache(providerKey) {
  try { window.localStorage.removeItem(providerKey ? cacheKeyFor(providerKey) : activeCacheKey()); } catch { /* Ignore. */ }
}

/** Large uploads go compressed. A server that cannot read that says so before it changes anything, so the same request is sent again as it was. */
async function performRequest(target, path, { body, ...options } = {}) {
  const serialized = body === undefined ? undefined : JSON.stringify(body);
  const compressed = compressedUploads.allowedFor(target) ? await compressBody(serialized) : null;
  if (!compressed) return sendRequest(target, path, options, serialized);
  try {
    return await sendRequest(target, path, { ...options, headers: { ...options.headers, ...compressedUploads.headers } }, compressed);
  } catch (error) {
    if (![400, 415].includes(error?.status)) throw error;
    const result = await sendRequest(target, path, options, serialized);
    compressedUploads.refused();
    return result;
  }
}

async function sendRequest(target, path, { method = "GET", headers = {}, timeout }, serialized) {
  const customTarget = target.kind === "custom" ? target : null;
  const isWrite = !["GET", "HEAD"].includes(method);
  if (customTarget) {
    const customHeaders = new Headers({ accept: "application/json", ...headers });
    if (serialized !== undefined) customHeaders.set("content-type", "application/json");
    if (customTarget.dbUri) customHeaders.set("X-Sketchizi-DB-Config", customTarget.dbUri);
    // A self-hosted sidecar's CORS allowlist rarely includes Idempotency-Key, and one unlisted header makes the browser
    // block the whole request ("Failed to fetch") while ordinary saves keep working. The same client id already travels
    // in the request body, so the header is only sent to hosted targets (Saved Files / the hosted Postgres proxy).
    if (customTarget.url) customHeaders.delete("idempotency-key");
    const isRemoteProxy = !customTarget.url;
    let response;
    try {
      response = await fetch(`${customTarget.url}${PREFIX}${path}`, {
        method,
        credentials: isRemoteProxy ? "include" : "omit",
        cache: "no-store",
        headers: customHeaders,
        body: serialized,
        signal: timeoutSignal(timeout),
      });
    } catch (error) {
      const failure = unreachableCustomTarget(requestFailure(error, "Could not reach your Postgres BYODB target."), customTarget);
      if (failure.code === "byodb_unreachable") {
        // The browser reports a stopped sidecar and a single blocked/dropped request identically. A cheap GET tells
        // them apart: if the sidecar answers, it is up and THIS request is what failed, so say that instead.
        if (customTarget.url && await sidecarAnswers(customTarget.url)) {
          failure.message = `The sidecar at ${customTarget.url} is running, but ${method} ${path} failed before any response arrived `
            + "(a CORS block, a dropped connection or a request that is too large). Check the red request in the browser Network tab.";
          failure.reachable = true;
          noteCustomHealth("connected");
        } else {
          noteCustomHealth("unavailable", failure.message);
        }
      }
      throw failure;
    }
    // Any HTTP response, even an error one, proves the sidecar is reachable from this page.
    noteCustomHealth("connected");
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      const baseMessage = payload?.error || `Postgres BYODB request failed (${response.status}).`;
      const error = new Error(payload?.hint ? `${baseMessage} ${payload.hint}` : baseMessage);
      error.status = response.status;
      error.code = payload?.code || "workspace_request_failed";
      error.payload = payload;
      throw error;
    }
    if (response.status === 204) return null;
    return response.json();
  }
  const buildHeaders = async (forceToken) => {
    const requestHeaders = new Headers({ accept: "application/json", ...headers });
    if (serialized !== undefined) requestHeaders.set("content-type", "application/json");
    if (isWrite) {
      try {
        Object.entries(await getWriteCsrfHeaders(forceToken)).forEach(([key, value]) => requestHeaders.set(key, value));
      } catch (error) { throw requestFailure(error, error?.message); }
    }
    return requestHeaders;
  };
  // Reads are idempotent, so one automatic retry on a transient timeout is safe.
  // Writes are never retried after a timeout (it may have been applied), but a
  // 403 means the server rejected the request, so one retry with a fresh
  // security token is safe and avoids a manual page refresh.
  const attempts = method === "GET" ? 2 : 1;
  let csrfRetried = false;
  let forceToken = false;
  for (let attempt = 1; ; attempt += 1) {
    const requestHeaders = await buildHeaders(forceToken);
    forceToken = false;
    let response;
    try {
      response = await fetch(`${PREFIX}${path}`, {
        method,
        credentials: "include",
        cache: "no-store",
        headers: requestHeaders,
        body: serialized,
        signal: timeoutSignal(timeout),
      });
    } catch (error) {
      const failure = requestFailure(error, "Saved Files is temporarily unavailable.");
      if (attempt >= attempts || failure.code !== "workspace_timeout") throw failure;
      continue;
    }
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      if (isWrite && !csrfRetried && isCsrfRejection(response.status, payload)) {
        csrfRetried = true;
        clearCsrfTokenCache();
        forceToken = true;
        attempt -= 1;
        continue;
      }
      const error = new Error(payload?.code === "diagram_limit_reached" ? describeDiagramLimitError(payload) : (payload?.error || `Workspace request failed (${response.status}).`));
      error.status = response.status;
      error.code = payload?.code || "workspace_request_failed";
      error.payload = payload;
      throw error;
    }
    if (response.status === 204) return null;
    return response.json();
  }
}

/**
 * Every workspace call goes through here. The target is snapshotted ONCE, so a request always completes against
 * the provider it was issued for, even if the user switches while it is in flight.
 *  - Ownership guard: an ID issued by another provider is refused before any network call.
 *  - Stale reads: a read that finished after the target changed is discarded, never applied to the new target.
 *  - Writes are tracked so a switch can let them settle first.
 */
async function request(path, options = {}) {
  const target = resolveRemoteTarget();
  const method = options.method || "GET";
  const isWrite = !["GET", "HEAD"].includes(method);
  const subject = parseWorkspacePath(path);
  if (subject) assertOwnedBy(subject.kind, subject.id, target.key);
  if (path === "/diagrams" && options.body?.projectId) assertOwnedBy("p", options.body.projectId, target.key);
  const run = performRequest(target, path, options);
  const result = await (isWrite ? trackPendingWrite(run) : run);
  if (!isWrite && getStorageEpoch() !== target.epoch) throw new StorageEpochChangedError();
  registerResponseOwners(path, result, target.key);
  return result;
}

const rawGetDiagram = (diagramId) => request(`/diagrams/${encodeURIComponent(diagramId)}`);
// "light": the answer is the file's name and dates, without its drawing.
const rawUpdateDiagram = (diagramId, metadata) => request(`/diagrams/${encodeURIComponent(diagramId)}?view=light`, { method: "PATCH", body: metadata });
const readDiagram = (diagramId) => getOfflineLayer().readDiagram(diagramId, () => rawGetDiagram(diagramId));

/**
 * Plain network calls with no offline behaviour. The background sync engine replays the outbox through these,
 * so a replay can never re-queue itself or be answered from the cache.
 */
export const workspaceTransport = Object.freeze({
  getDiagram: rawGetDiagram,
  saveDiagram: (diagramId, revision, document) => request(`/diagrams/${encodeURIComponent(diagramId)}`, {
    method: "PUT", headers: { "if-match": String(revision) }, body: document, timeout: DRAWING_WRITE_TIMEOUT_MS,
  }),
  // `clientId` makes a replayed create idempotent on servers that honour the Idempotency-Key header.
  createDiagram: (diagram) => request("/diagrams", {
    method: "POST", body: diagram, timeout: DRAWING_WRITE_TIMEOUT_MS,
    headers: diagram?.clientId ? { "idempotency-key": String(diagram.clientId) } : undefined,
  }),
  updateDiagram: rawUpdateDiagram,
  loadTasks: () => request("/tasks"),
  saveTasks: (revision, list) => request("/tasks", { method: "PUT", headers: { "if-match": String(revision) }, body: list, timeout: TASKS_WRITE_TIMEOUT_MS }),
});

export const workspaceClient = Object.freeze({
  getLimits: () => request("/limits"),
  listProjects: () => request("/projects"),
  createProject: (project) => request("/projects", { method: "POST", body: project }),
  getProject: (projectId) => request(`/projects/${encodeURIComponent(projectId)}`),
  updateProject: (projectId, project) => request(`/projects/${encodeURIComponent(projectId)}`, { method: "PATCH", body: project }),
  deleteProject: (projectId) => request(`/projects/${encodeURIComponent(projectId)}`, { method: "DELETE" }),
  listDiagrams: (projectId) => request(`/projects/${encodeURIComponent(projectId)}/diagrams?view=light`, { timeout: PROJECT_FILES_TIMEOUT_MS }),
  createDiagram: workspaceTransport.createDiagram,
  // Read-through: the last copy opened on this device (plus unsynced local edits) is served when the server is unreachable.
  getDiagram: readDiagram,
  // The file as it is saved, for a picture or a download: it does not count as opened.
  peekDiagram: (diagramId) => request(`/diagrams/${encodeURIComponent(diagramId)}?view=preview`, { timeout: PROJECT_FILES_TIMEOUT_MS })
    .catch((error) => { if (!getOfflineLayer().isOfflineFailure(error)) throw error; return readDiagram(diagramId); }),
  // Earlier states of a file that the server kept.
  listVersions: (diagramId) => request(`/diagrams/${encodeURIComponent(diagramId)}/versions`),
  getVersion: (diagramId, revision) => request(`/diagrams/${encodeURIComponent(diagramId)}/versions/${encodeURIComponent(revision)}`, { timeout: PROJECT_FILES_TIMEOUT_MS }),
  saveDiagram: workspaceTransport.saveDiagram,
  // Metadata patches are idempotent merges: when offline they are queued and replayed, not lost.
  updateDiagram: (diagramId, metadata) => rawUpdateDiagram(diagramId, metadata).catch((error) => getOfflineLayer().queueMeta(diagramId, metadata, error)),
  // Chapter sequence metadata (orderIndex / chapterStatus). Sent as a metadata-only
  // PATCH so it never touches the saved scene document or its revision.
  updateDiagramChapter: (diagramId, chapter) => {
    const body = {
      ...(Number.isInteger(chapter?.orderIndex) ? { orderIndex: chapter.orderIndex } : {}),
      ...(typeof chapter?.chapterStatus === "string" ? { chapterStatus: chapter.chapterStatus } : {}),
    };
    return rawUpdateDiagram(diagramId, body).catch((error) => getOfflineLayer().queueMeta(diagramId, body, error));
  },
  duplicateDiagram: (diagramId) => request(`/diagrams/${encodeURIComponent(diagramId)}/duplicate`, { method: "POST" }),
  deleteDiagram: (diagramId) => request(`/diagrams/${encodeURIComponent(diagramId)}`, { method: "DELETE" }),
});

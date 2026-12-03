import { workspaceClient } from "../../features/workspace/workspaceClient.js";
import { loadCanvasTabs, saveCanvasTabs } from "../../persistence.js";
import { TASK_STORAGE_KEY } from "../../features/tasks/taskStore.js";

export const STORAGE_MODE_KEY = "sketchizi_storage_mode";
export const CUSTOM_BACKEND_URL_KEY = "sketchizi_custom_backend_url";
export const CUSTOM_DB_CONFIG_KEY = "sketchizi_custom_db_config";
export const DEFAULT_LOCAL_BACKEND_URL = "";

export function getActiveStorageMode() {
  try {
    const mode = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (mode === "custom_postgres" || mode === "neon_cloud" || mode === "local_browser") return mode;
  } catch { /* ignore */ }
  return "local_browser";
}

export function setActiveStorageMode(mode) {
  try { window.localStorage.setItem(STORAGE_MODE_KEY, mode); } catch { /* ignore */ }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("sketchizi:storage-mode-changed", { detail: { mode } }));
  }
}

export function getCustomBackendConfig() {
  try {
    return {
      url: (window.localStorage.getItem(CUSTOM_BACKEND_URL_KEY) || "").trim().replace(/\/+$/, ""),
      dbUri: (window.localStorage.getItem(CUSTOM_DB_CONFIG_KEY) || "").trim(),
    };
  } catch {
    return { url: "", dbUri: "" };
  }
}

export function saveCustomBackendConfig({ url = "", dbUri = "" }) {
  try {
    const cleanUrl = (url || "").trim().replace(/\/+$/, "");
    if (cleanUrl) window.localStorage.setItem(CUSTOM_BACKEND_URL_KEY, cleanUrl);
    else window.localStorage.removeItem(CUSTOM_BACKEND_URL_KEY);

    if (dbUri && dbUri.trim()) window.localStorage.setItem(CUSTOM_DB_CONFIG_KEY, dbUri.trim());
    else window.localStorage.removeItem(CUSTOM_DB_CONFIG_KEY);
  } catch { /* ignore */ }
}

function buildCustomHeaders(dbUri) {
  const headers = { Accept: "application/json", "Content-Type": "application/json" };
  if (dbUri) headers["X-Sketchizi-DB-Config"] = dbUri;
  return headers;
}

export const LocalBrowserAdapter = {
  id: "local_browser",
  async healthCheck() { return { ok: true, mode: "local_browser" }; },
  async listWorkspaces() { return loadCanvasTabs(); },
  async getWorkspace(id) {
    const tabs = await loadCanvasTabs();
    return Array.isArray(tabs) ? tabs.find((t) => t.id === id) || null : null;
  },
  async saveWorkspace(tabs) { return saveCanvasTabs(tabs); },
  async deleteWorkspace(id) {
    const tabs = await loadCanvasTabs();
    if (!Array.isArray(tabs)) return;
    return saveCanvasTabs(tabs.filter((t) => t.id !== id));
  },
  async listTasks() {
    try { return JSON.parse(window.localStorage.getItem(TASK_STORAGE_KEY) || "null") || { tasks: [], edges: [] }; }
    catch { return { tasks: [], edges: [] }; }
  },
  async saveTasks(payload) {
    try { window.localStorage.setItem(TASK_STORAGE_KEY, JSON.stringify(payload)); } catch { /* ignore */ }
  },
};

export const NeonCloudAdapter = {
  id: "neon_cloud",
  healthCheck: () => workspaceClient.getLimits(),
  listWorkspaces: () => workspaceClient.listProjects(),
  getWorkspace: (id) => workspaceClient.getDiagram(id),
  saveWorkspace: ({ diagramId, revision, document, projectId, name, format }) =>
    diagramId
      ? workspaceClient.saveDiagram(diagramId, revision, document)
      : workspaceClient.createDiagram({ projectId, name, format, document }),
  deleteWorkspace: (id) => workspaceClient.deleteDiagram(id),
  listTasks: () => LocalBrowserAdapter.listTasks(),
  saveTasks: (payload) => LocalBrowserAdapter.saveTasks(payload),
};

export const CustomPostgresAdapter = {
  id: "custom_postgres",
  async request(path, { method = "GET", body, headers: extraHeaders = {}, overrideUrl, overrideDbUri } = {}) {
    const cfg = getCustomBackendConfig();
    const baseUrl = (overrideUrl !== undefined ? overrideUrl : cfg.url).trim().replace(/\/+$/, "");
    const dbUri = (overrideDbUri !== undefined ? overrideDbUri : cfg.dbUri).trim();
    const isRemoteProxy = !baseUrl;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      credentials: isRemoteProxy ? "include" : "omit",
      headers: { ...buildCustomHeaders(dbUri), ...extraHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      const message = payload?.error || `Postgres BYODB router error (${res.status})`;
      const error = new Error(payload?.hint ? `${message} ${payload.hint}` : message);
      error.status = res.status;
      error.code = payload?.code || "byodb_error";
      error.payload = payload;
      throw error;
    }
    return payload;
  },
  healthCheck(opts) { return this.request("/api/health/db", opts); },
  bootstrap(opts) { return this.request("/api/byodb/bootstrap", { method: "POST", ...opts }); },
  listWorkspaces() { return this.request("/api/workspace/projects"); },
  getWorkspace(id) { return this.request(`/api/workspace/diagrams/${encodeURIComponent(id)}`); },
  async saveWorkspace({ projectId, diagramId, revision, name, format = "excalidraw", document }) {
    if (diagramId) {
      return this.request(`/api/workspace/diagrams/${encodeURIComponent(diagramId)}`, {
        method: "PUT",
        // The backend requires If-Match; never send a save without the revision it is based on.
        headers: { "If-Match": String(revision ?? 1) },
        body: document,
      });
    }
    return this.request("/api/workspace/diagrams", {
      method: "POST",
      body: { projectId, name, format, document },
    });
  },
  deleteWorkspace(id) { return this.request(`/api/workspace/diagrams/${encodeURIComponent(id)}`, { method: "DELETE" }); },
  listTasks() { return this.request("/api/byodb/tasks"); },
  saveTasks(payload) { return this.request("/api/byodb/tasks", { method: "PUT", body: payload }); },
};

export function getStorageAdapter() {
  const mode = getActiveStorageMode();
  if (mode === "custom_postgres") return CustomPostgresAdapter;
  if (mode === "neon_cloud") return NeonCloudAdapter;
  return LocalBrowserAdapter;
}

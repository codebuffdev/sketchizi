// Browser client for the Notion integration (/api/notion/*, proxied by functions/api/notion). It never sees Notion
// tokens: every call uses the Sketchizi session cookie, and mutating calls carry the CSRF header.

import { ensureBackendReady } from "../backend/backendWarmup.js";
import { fetchWithCsrfRetry } from "../auth/csrfClient.js";

const BASE = "/api/notion";

export class NotionApiError extends Error {
  constructor(message, { status = 0, code = "", details = {} } = {}) {
    super(message);
    this.name = "NotionApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, { method = "GET", body, contentType = "application/json", signal } = {}) {
  await ensureBackendReady();
  const headers = { accept: "application/json" };
  let payload;
  if (body !== undefined) {
    headers["content-type"] = contentType;
    payload = contentType === "application/json" ? JSON.stringify(body) : body;
  }
  let response;
  try {
    response = await fetchWithCsrfRetry(`${BASE}${path}`, { method, headers, body: payload, credentials: "same-origin", cache: "no-store", signal });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    if (error?.code === "csrf_unavailable") throw new NotionApiError("Could not prepare a secure request. Refresh the page and try again.", { code: "csrf_unavailable" });
    throw new NotionApiError("Sketchizi could not reach its server. Check your connection and try again.", { code: "network_error" });
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.status === 401) throw new NotionApiError("Your Sketchizi session expired. Sign in again.", { status: 401, code: "unauthorized" });
  if (!response.ok) {
    const { error, code, ...details } = data || {};
    throw new NotionApiError(error || "The Notion request failed. Try again.", { status: response.status, code: code || "", details });
  }
  return data;
}

const enc = encodeURIComponent;

/** The bytes of a picture stored in Notion. The browser cannot fetch them itself, so they come through the server. */
async function livePicture(blockId, signal) {
  await ensureBackendReady();
  let response;
  try {
    response = await fetch(`${BASE}/live/picture?blockId=${enc(blockId)}`, { headers: { accept: "image/png, application/json" }, credentials: "same-origin", cache: "no-store", signal });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new NotionApiError("Sketchizi could not reach its server. Check your connection and try again.", { code: "network_error" });
  }
  if (!response.ok) {
    const { error, code } = (await response.json().catch(() => null)) || {};
    throw new NotionApiError(error || "The picture could not be read from Notion.", { status: response.status, code: code || "" });
  }
  return response.blob();
}

export const notionClient = {
  status: (signal) => request("/status", { signal }),
  /** Starts the OAuth flow (full-page navigation; the backend keeps the state and the token). */
  connect(returnTo = window.location.pathname + window.location.search + window.location.hash) {
    const safe = typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
    return ensureBackendReady().then(() => { window.location.assign(`${BASE}/connect?returnTo=${enc(safe)}`); });
  },
  disconnect: ({ force = false } = {}) => request(`/connection${force ? "?force=true" : ""}`, { method: "DELETE" }),
  searchPages: ({ query = "", cursor = "", pageSize = 20, signal } = {}) =>
    request(`/pages?pageSize=${pageSize}${query ? `&query=${enc(query)}` : ""}${cursor ? `&cursor=${enc(cursor)}` : ""}`, { signal }),
  recentPages: (signal) => request("/pages/recent", { signal }),
  uploadAsset: (blob, filename) => request(`/assets?filename=${enc(filename || "image.png")}`, { method: "POST", body: blob, contentType: blob.type || "image/png" }),
  createSnapshot: (snapshot) => request("/snapshots", { method: "POST", body: snapshot }),
  publish: ({ snapshotId, destination, idempotencyKey }) => request("/publish", { method: "POST", body: { snapshotId, destination, idempotencyKey } }),
  job: (jobId, signal) => request(`/publish/jobs/${enc(jobId)}`, { signal }),
  resume: (jobId, { recreateSection = false } = {}) => request(`/publish/jobs/${enc(jobId)}/resume`, { method: "POST", body: { recreateSection } }),
  targets: (documentId, signal) => request(`/targets?documentId=${enc(documentId)}`, { signal }),
  removeLink: (targetId) => request(`/targets/${enc(targetId)}`, { method: "DELETE" }),
  history: ({ documentId, targetId, limit = 20 } = {}) =>
    request(`/history?limit=${limit}${documentId ? `&documentId=${enc(documentId)}` : ""}${targetId ? `&targetId=${enc(targetId)}` : ""}`),
  archiveDocument: (documentId) => request("/documents/archive", { method: "POST", body: { documentId } }),
  /* Live documents ("Open from Notion"): read a page as Markdown, poll its revision, merge and write back. */
  livePage: (pageId, signal) => request(`/live/page?pageId=${enc(pageId)}`, { signal }),
  liveRevision: (pageId, signal) => request(`/live/revision?pageId=${enc(pageId)}`, { signal }),
  liveSync: (body, signal) => request("/live/sync", { method: "POST", body, signal }),
  livePicture,
  childPages: (pageId, signal) => request(`/pages/children?pageId=${enc(pageId)}`, { signal }),
  liveFile: (blockId, signal) => request(`/live/file?blockId=${enc(blockId)}`, { signal }),
};

/* ------------------------------------------------------------------ remembered publications (this browser) */
// Lets the app archive Notion links when a local document is permanently deleted, without asking the server about
// every deleted tab. Only document ids are stored here, never tokens or page content.

const PUBLISHED_KEY = "sketchizi.notion.publishedDocuments";

function storage() { try { return window.localStorage; } catch { return null; } }

export function rememberPublishedDocument(documentId) {
  const store = storage();
  if (!store || !documentId) return;
  try {
    const list = new Set(JSON.parse(store.getItem(PUBLISHED_KEY) || "[]"));
    list.add(documentId);
    store.setItem(PUBLISHED_KEY, JSON.stringify([...list].slice(-500)));
  } catch { /* storage full or blocked: archiving on delete is best effort */ }
}

/** Archives the Notion mappings of a permanently deleted local document (best effort; Notion pages are never deleted). */
export function archiveDeletedDocument(documentId) {
  const store = storage();
  if (!store || !documentId) return;
  let list;
  try { list = new Set(JSON.parse(store.getItem(PUBLISHED_KEY) || "[]")); } catch { return; }
  if (!list.has(documentId)) return;
  notionClient.archiveDocument(documentId).then(() => {
    list.delete(documentId);
    try { store.setItem(PUBLISHED_KEY, JSON.stringify([...list])); } catch { /* ignore */ }
  }).catch(() => { /* signed out or offline: the mapping stays until the next attempt */ });
}

export const NOTION_ERROR_MESSAGES = {
  not_configured: "The Notion integration is not set up on this Sketchizi server yet.",
  authorization_denied: "Notion authorization was cancelled.",
  invalid_state: "The Notion authorization could not be verified. Please try again.",
  session_expired: "Your Sketchizi session expired during Notion authorization. Sign in and try again.",
  sign_in_required: "Sign in to Sketchizi before connecting Notion.",
  connection_failed: "Sketchizi could not connect to Notion. Please try again.",
};

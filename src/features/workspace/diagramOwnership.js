/**
 * Which storage provider owns which project / diagram.
 *
 * A diagram ID is only meaningful on the provider that issued it. This registry remembers the issuer of every
 * ID the app has seen, so a Cloud canvas can never be read from, saved to or deleted on Custom Postgres (or the
 * reverse) just because the active target changed. The guard lives in workspaceClient, below every caller.
 *
 * Canvases persisted before this feature carry no provider stamp. They are Cloud canvases and are always
 * treated as such (never reinterpreted as Custom Postgres).
 */
import { CLOUD_PROVIDER_KEY, providerLabel } from "../../services/storage/storageTargets.js";

const owners = new Map(); // "d:<diagramId>" | "p:<projectId>" -> provider key

const ownerKey = (kind, id) => `${kind}:${id}`;

/** First write wins: an ID that has an owner is never reassigned to another provider. */
export function registerOwner(kind, id, providerKey) {
  if (!id || !providerKey) return;
  const key = ownerKey(kind, String(id));
  if (!owners.has(key)) owners.set(key, providerKey);
}

export function ownerOf(kind, id) {
  return id ? owners.get(ownerKey(kind, String(id))) || null : null;
}

export class StorageTargetMismatchError extends Error {
  constructor({ ownerKey: owner, activeKey }) {
    super(`This item belongs to ${providerLabel(owner)}, but ${providerLabel(activeKey)} is the active storage. `
      + `Nothing was sent. Switch back to ${providerLabel(owner)} to sync it; your edits are kept in this browser.`);
    this.name = "StorageTargetMismatchError";
    this.code = "storage_target_mismatch";
    // 423 is deliberately not 409/412 (revision conflict) and not retryable (see isRetryableSaveError).
    this.status = 423;
    this.ownerKey = owner;
    this.activeKey = activeKey;
  }
}

export class StorageEpochChangedError extends Error {
  constructor() {
    super("The storage target changed while this request was in flight; its result was discarded.");
    this.name = "StorageEpochChangedError";
    this.code = "storage_epoch_changed";
    this.status = 0;
    this.stale = true;
  }
}

export const isStaleStorageError = (error) => error?.code === "storage_epoch_changed";
export const isStorageMismatchError = (error) => error?.code === "storage_target_mismatch";

/** Throws before any network call when the item is owned by a different provider than the active one. */
export function assertOwnedBy(kind, id, activeKey) {
  const owner = ownerOf(kind, id);
  if (owner && owner !== activeKey) throw new StorageTargetMismatchError({ ownerKey: owner, activeKey });
}

/** `/diagrams/abc/duplicate` -> { kind: "d", id: "abc" }; `/projects/p1/diagrams` -> { kind: "p", id: "p1" }. */
export function parseWorkspacePath(path) {
  const match = /^\/(projects|diagrams)\/([^/?#]+)/.exec(String(path || ""));
  if (!match) return null;
  let id = match[2];
  try { id = decodeURIComponent(id); } catch { /* keep raw */ }
  return { kind: match[1] === "projects" ? "p" : "d", id };
}

const rowsOf = (value) => (Array.isArray(value) ? value : []);

/** Records the issuer of every project/diagram id found in a successful response. Tolerant of response shapes. */
export function registerResponseOwners(path, result, providerKey) {
  if (!result || typeof result !== "object") return;
  const p = String(path || "");
  const reg = (kind, row) => { if (row && typeof row === "object" && row.id) registerOwner(kind, row.id, providerKey); };
  const regAll = (kind, list) => rowsOf(list).forEach((row) => reg(kind, row));

  if (p.startsWith("/projects")) {
    const [, sub] = /^\/projects\/[^/?#]+\/(diagrams)/.exec(p) || [];
    if (sub) {
      regAll("d", result);
      regAll("d", result.diagrams); regAll("d", result.items); regAll("d", result.data);
      return;
    }
    regAll("p", result);
    regAll("p", result.projects); regAll("p", result.items); regAll("p", result.data);
    reg("p", result); reg("p", result.project);
    return;
  }
  if (p.startsWith("/diagrams")) {
    reg("d", result); reg("d", result.diagram); reg("d", result.data);
    if (result.projectId) registerOwner("p", result.projectId, providerKey);
  }
}

/** The tab's provider: its stamp, or Cloud for canvases saved before provider stamps existed. */
export function tabProviderKey(tab) {
  const session = tab?.snapshot?.cloudSession;
  if (!session?.active || !session?.diagramId) return null;
  return session.providerId || CLOUD_PROVIDER_KEY;
}

/** Call on startup with the restored tabs, BEFORE any refresh, so every cloud-bound tab has a known owner. */
export function registerTabOwners(tabs) {
  (Array.isArray(tabs) ? tabs : []).forEach((tab) => {
    const provider = tabProviderKey(tab);
    if (provider) registerOwner("d", tab.snapshot.cloudSession.diagramId, provider);
    const projectId = tab?.snapshot?.cloudSession?.projectId;
    if (provider && projectId) registerOwner("p", projectId, provider);
  });
}

/** Adds `providerId` to unstamped cloud-bound tabs whose owner is known. Existing stamps are never changed. */
export function stampTabOwners(tabs) {
  if (!Array.isArray(tabs)) return tabs;
  let changed = false;
  const next = tabs.map((tab) => {
    const session = tab?.snapshot?.cloudSession;
    if (!session?.diagramId || session.providerId) return tab;
    const owner = ownerOf("d", session.diagramId);
    if (!owner) return tab;
    changed = true;
    return { ...tab, snapshot: { ...tab.snapshot, cloudSession: { ...session, providerId: owner } } };
  });
  return changed ? next : tabs;
}

/** True when a tab may sync with the given active remote provider. Tabs that are not cloud-bound always may. */
export function tabBelongsToProvider(tab, activeKey) {
  const provider = tabProviderKey(tab);
  return !provider || provider === activeKey;
}

export function __resetOwnershipForTests() { owners.clear(); }

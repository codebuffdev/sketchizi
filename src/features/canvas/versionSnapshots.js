// Per-canvas version snapshots for the tab-bar Version History popover.
//
// Snapshots are manual checkpoints of the canvas elements, kept in localStorage under the canvas's activity key
// (same key chapterActivity uses). A record is { snapshots: [...newest first], viewedAt }. `viewedAt` drives the
// small "something new" dot on the History icon: it is stamped when the popover opens.

import { formatShortDate } from "./chapterActivity.js";

export const MAX_SNAPSHOTS = 12;
export const MAX_SNAPSHOT_BYTES = 2.5 * 1024 * 1024; // per canvas, across all snapshots
const KEY_PREFIX = "sketchizi.version-snapshots.v1:";

const memory = new Map();
const listeners = new Set();
let version = 0;

const storage = () => { try { return typeof window !== "undefined" ? window.localStorage : null; } catch { return null; } };
const emit = () => { version += 1; listeners.forEach((listener) => listener()); };
const emptyRecord = () => ({ snapshots: [], viewedAt: null });

function load(key) {
  if (memory.has(key)) return memory.get(key);
  let record = emptyRecord();
  try {
    const raw = storage()?.getItem(KEY_PREFIX + key);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.snapshots)) {
      record = {
        snapshots: parsed.snapshots.filter((s) => s && typeof s.id === "string" && Array.isArray(s.elements) && Number.isFinite(new Date(s.createdAt).getTime())),
        viewedAt: Number.isFinite(parsed.viewedAt) ? parsed.viewedAt : null,
      };
    }
  } catch { /* corrupt or unavailable storage: start empty */ }
  memory.set(key, record);
  return record;
}

function persist(key, record) {
  memory.set(key, record);
  try { storage()?.setItem(KEY_PREFIX + key, JSON.stringify(record)); return true; } catch { return false; }
}

const sizeOf = (snapshot) => { try { return JSON.stringify(snapshot.elements).length; } catch { return 0; } };

/** Relative age for a snapshot row: "Just now", "2h ago", "9h ago", "3d ago", then a short date. */
export function formatSnapshotAge(value, now = Date.now()) {
  const minutes = Math.floor(Math.max(0, now - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days <= 7) return `${days}d ago`;
  return formatShortDate(value, now);
}

/** Drops the oldest snapshots until both the count and byte limits hold (the newest one always survives). */
export function trimSnapshots(snapshots, { maxCount = MAX_SNAPSHOTS, maxBytes = MAX_SNAPSHOT_BYTES } = {}) {
  const kept = snapshots.slice(0, maxCount);
  let total = kept.reduce((sum, s) => sum + sizeOf(s), 0);
  while (kept.length > 1 && total > maxBytes) total -= sizeOf(kept.pop());
  return kept;
}

/**
 * Elements to hand to `updateScene` so the canvas ends up showing `snapshotElements`. Elements that exist now but
 * not in the snapshot are tombstoned (isDeleted) rather than dropped, and every touched element gets a higher
 * version so collaboration/undo treat the restore as an ordinary edit.
 */
export function buildRestoreElements(snapshotElements, currentElements, { now = Date.now(), rand = Math.random } = {}) {
  const current = new Map((currentElements || []).map((el) => [el.id, el]));
  const inSnapshot = new Set();
  const nonce = () => Math.floor(rand() * 2 ** 31);
  const restored = (snapshotElements || []).map((el) => {
    inSnapshot.add(el.id);
    const live = current.get(el.id);
    return { ...el, isDeleted: false, version: Math.max(live?.version || 0, el.version || 0) + 1, versionNonce: nonce(), updated: now };
  });
  const removed = (currentElements || []).filter((el) => !inSnapshot.has(el.id)).map((el) => (
    el.isDeleted ? el : { ...el, isDeleted: true, version: (el.version || 0) + 1, versionNonce: nonce(), updated: now }
  ));
  return [...restored, ...removed];
}

export const versionSnapshotStore = {
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  getVersion: () => version,
  list: (key) => (key ? load(key).snapshots : []),
  viewedAt: (key) => (key ? load(key).viewedAt : null),

  /** Returns the new snapshot, or null when there is nothing to save or storage refused it. */
  add(key, { elements, label = "Manual snapshot", now = Date.now(), rand = Math.random } = {}) {
    if (!key || !Array.isArray(elements)) return null;
    const live = elements.filter((el) => el && !el.isDeleted);
    const snapshot = {
      id: `${now.toString(36)}-${Math.floor(rand() * 36 ** 4).toString(36)}`,
      createdAt: new Date(now).toISOString(),
      label,
      elementCount: live.length,
      elements: JSON.parse(JSON.stringify(live)),
    };
    const record = load(key);
    const next = { ...record, snapshots: trimSnapshots([snapshot, ...record.snapshots]), viewedAt: now };
    if (!persist(key, next)) {
      // Quota: retry once keeping only this snapshot so the checkpoint the user just asked for is not lost.
      if (!persist(key, { ...next, snapshots: [snapshot] })) { memory.set(key, record); return null; }
    }
    emit();
    return snapshot;
  },

  remove(key, id) {
    if (!key) return;
    const record = load(key);
    persist(key, { ...record, snapshots: record.snapshots.filter((s) => s.id !== id) });
    emit();
  },

  /** Stamp "seen" (clears the dot). `at` lets callers initialise to the last edit instead of now. */
  markViewed(key, at = Date.now()) {
    if (!key) return;
    const record = load(key);
    if (record.viewedAt != null && record.viewedAt >= at) return;
    persist(key, { ...record, viewedAt: at });
    emit();
  },

  /** True when the canvas was edited, or a snapshot was taken, after the history popover was last opened. */
  hasUnviewed(key, updatedAt) {
    if (!key) return false;
    const { snapshots, viewedAt } = load(key);
    if (viewedAt == null) return false;
    const edited = Number.isFinite(new Date(updatedAt).getTime()) && new Date(updatedAt).getTime() > viewedAt;
    return edited || snapshots.some((s) => new Date(s.createdAt).getTime() > viewedAt);
  },

  reset(key) { memory.delete(key); try { storage()?.removeItem(KEY_PREFIX + key); } catch { /* ignore */ } emit(); },
};

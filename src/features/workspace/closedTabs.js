/**
 * Recently closed canvas tabs ("local drafts").
 *
 * Pure helpers only: the persistence layer (persistence.js) stores the list in
 * IndexedDB and App.jsx wires the UI. Keeping the rules here makes them easy
 * to regression-test without mounting Excalidraw.
 */

import { currentName, withCurrentName } from "./tabLabel.js";
import { describeContent, hasOwnContent } from "./tabContent.js";

export const MAX_CLOSED_TABS = 15;

function isLiveElement(element) {
  return Boolean(element) && !element.isDeleted;
}

/** True when the tab has scene content or an explicitly active studio session to recover. */
export function snapshotHasContent(snapshot) {
  return Boolean(snapshot?.systemDesign?.active)
    || (Array.isArray(snapshot?.elements) && snapshot.elements.some(isLiveElement));
}

/**
 * A tab is "backed" when its work already lives in a real file or cloud
 * document. Everything else only exists as a browser draft.
 */
export function isTabBackedByFileOrCloud(snapshot) {
  if (!snapshot) return false;
  const cloud = Boolean(snapshot.cloudSession?.active && snapshot.cloudSession?.diagramId && snapshot.cloudDetached !== true);
  return cloud || Boolean(snapshot.file);
}

/** Build a persistable closed-tab record. Returns null for tabs without content. */
export function buildClosedTabRecord(tab, snapshot, now = Date.now()) {
  const source = snapshot || tab?.snapshot || {};
  if (!tab || !(snapshotHasContent(source) || hasOwnContent(tab))) return null;
  return buildTabRecord(tab, source, now);
}

/** A tab as something to put away and open again later: detached from a cloud document, a file and a saved browser file. */
export function buildTabRecord(tab, source, now = Date.now()) {
  const { snapshot: _ignored, dirty: _dirty, active: _active, todoTabActive: _todoActive, browserFileId: _file, ...shell } = tab;
  return {
    closedId: `closed-${now}-${String(tab.id || "tab").replace(/[^\w-]/g, "")}`,
    closedAt: now,
    originalId: tab.id,
    name: tab.name || "Untitled canvas",
    tab: { ...shell, todoTabOpen: false },
    snapshot: {
      elements: Array.isArray(source?.elements) ? source.elements : [],
      appState: source.appState || {},
      files: source.files || {},
      metadata: source.metadata || {},
      extensions: source.extensions || {},
      format: source.format || "excalidraw",
      // System Design mode and controls travel with the scene into closed-tab recovery.
      systemDesign: source.systemDesign || tab.snapshot?.systemDesign || { active: false, studioMode: "canvas", simRunning: false, baseRps: 10000, inspectorOpen: false },
      // A reopened draft is a plain browser draft: it must not silently
      // re-attach to a cloud document or file handle that may have moved on.
      file: null,
      fileSceneSignature: null,
      cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
      cloudDetached: true,
      cloudSaveState: { state: "inactive", error: "" },
      cloudDocumentName: "Cloud diagram",
    },
  };
}

/** Hard ceiling, even counting records kept because a document still embeds them. */
export const MAX_PROTECTED_CLOSED_TABS = 40;

/**
 * Newest first, de-duplicated by closedId, capped at MAX_CLOSED_TABS.
 * `protectedIds` (tab ids still embedded or linked from a document) are never evicted by the normal cap, so a diagram
 * embed can always be recovered; only MAX_PROTECTED_CLOSED_TABS bounds the list in that case.
 */
export function pushClosedTab(list, record, max = MAX_CLOSED_TABS, protectedIds = null) {
  const current = Array.isArray(list) ? list : [];
  if (!record) return current.slice(0, max);
  const next = [record, ...current.filter((item) => item?.closedId !== record.closedId)];
  const keep = protectedIds instanceof Set && protectedIds.size ? (item) => protectedIds.has(item?.originalId) : () => false;
  let free = max;
  const kept = next.filter((item, index) => {
    if (index === 0) { free -= 1; return true; }
    if (keep(item)) return true;
    if (free > 0) { free -= 1; return true; }
    return false;
  });
  return kept.slice(0, Math.max(max, MAX_PROTECTED_CLOSED_TABS));
}

/** The newest archived copy of a tab that has since been closed, or null. Lets an embed find its source by tab id. */
export function findClosedByOriginalId(list, tabId) {
  if (!tabId) return null;
  return (Array.isArray(list) ? list : []).find((item) => item?.originalId === tabId) ?? null;
}

export function removeClosedTab(list, closedId) {
  return (Array.isArray(list) ? list : []).filter((item) => item?.closedId !== closedId);
}

/** Drop malformed entries that could crash the UI after a bad write. */
export function normalizeClosedTabs(list, max = MAX_CLOSED_TABS) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item.closedId === "string" && item.snapshot && Array.isArray(item.snapshot.elements))
    .sort((a, b) => (b.closedAt || 0) - (a.closedAt || 0))
    .slice(0, max)
    .map((item) => ({ ...item, name: currentName(item.name) }));
}

/**
 * Turn a closed record back into an open tab. It keeps the tab's ORIGINAL id when that id is free, so every diagram
 * embed and link that points at `sketchizi://tab/<id>` finds it again without anyone editing a document. A fresh,
 * unique id is used only when the original is taken (for example the same tab was reopened twice).
 */
export function restoreClosedTab(record, existingIds = [], now = Date.now()) {
  if (!record?.snapshot) return null;
  const taken = new Set(existingIds);
  let id = typeof record.originalId === "string" && record.originalId && !taken.has(record.originalId) ? record.originalId : "";
  if (!id) {
    id = `canvas-${now}`;
    for (let n = 2; taken.has(id); n += 1) id = `canvas-${now}-${n}`;
  }
  return withCurrentName({
    ...(record.tab || {}),
    id,
    name: record.name || record.tab?.name || "Untitled canvas",
    dirty: true,
    pinned: false,
    todoTabOpen: false,
    todoTabActive: false,
    snapshot: record.snapshot,
  });
}

export function countLiveElements(record) {
  return (record?.snapshot?.elements || []).filter(isLiveElement).length;
}

/** What is in it: "3 elements", or "9 machines" for a tab that is no drawing. */
export function describeClosedContent(record) {
  const count = countLiveElements(record);
  return describeContent(record?.tab) || `${count} ${count === 1 ? "element" : "elements"}`;
}

/** Short relative label, e.g. "Closed 5 min ago". */
export function describeClosedAt(record, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - (record?.closedAt ?? now)) / 60000));
  if (minutes < 1) return "Closed just now";
  if (minutes < 60) return `Closed ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Closed ${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `Closed ${days} ${days === 1 ? "day" : "days"} ago`;
}

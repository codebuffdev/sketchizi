import { DEFAULT_FONT_FAMILY_ID, newTextFontFamilyId } from "./features/canvas/fontFamilyDefaults.js";
import { prepareTabsForPersistence, sanitizeTabsForPersistence } from "./features/workspace/tabSnapshot.js";
import { buildClosedTabRecord } from "./features/workspace/closedTabs.js";
import { applyLeaving, isCloudTab, idsFromOthers, planTabWrite, sameSign, signTab, writtenBy } from "./features/workspace/tabMerge.js";

const DB_NAME = "sketchizi-local-state";
const DB_VERSION = 4;
const STORE_NAME = "documents";
const DOCUMENT_ID = "main";
const RECENT_STORE_NAME = "recent-documents";
const FILE_HANDLE_STORE_NAME = "file-handles";
const DIRECTORY_HANDLE_STORE_NAME = "directory-handles";
const CANVAS_TABS_BACKUP_KEY = "sketchizi-canvas-tabs-pagehide";
const EMERGENCY_KEY = "sketchizi-emergency-backup";

export class PersistenceError extends Error {
  constructor(message, kind = "unknown", cause = null) {
    super(message);
    this.name = "PersistenceError";
    this.kind = kind;
    this.cause = cause;
  }
}

function classifyStorageError(error, fallback = "unknown") {
  const name = error?.name || "";
  const message = String(error?.message || "").toLowerCase();

  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED" || message.includes("quota") || message.includes("storage is full")) {
    return "quota";
  }
  if (name === "InvalidStateError" || message.includes("transaction is inactive") || message.includes("database connection is closing")) {
    return "unavailable";
  }
  return fallback;
}

function toPersistenceError(error, fallbackMessage, fallbackKind = "unknown") {
  if (error instanceof PersistenceError) return error;
  const kind = classifyStorageError(error, fallbackKind);
  const message = kind === "quota"
    ? "Browser storage is full. The sketch could not be saved locally."
    : fallbackMessage;
  return new PersistenceError(message, kind, error);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new PersistenceError("IndexedDB is not available in this browser.", "unavailable"));
      return;
    }

    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(toPersistenceError(error, "Unable to open local storage.", "unavailable"));
      return;
    }

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(RECENT_STORE_NAME)) {
        db.createObjectStore(RECENT_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(FILE_HANDLE_STORE_NAME)) {
        db.createObjectStore(FILE_HANDLE_STORE_NAME);
      }
      if (!db.objectStoreNames.contains(DIRECTORY_HANDLE_STORE_NAME)) {
        db.createObjectStore(DIRECTORY_HANDLE_STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(toPersistenceError(request.error, "Unable to open local storage.", "unavailable"));
    request.onblocked = () => reject(new PersistenceError("Local storage is blocked by another database connection.", "unavailable"));
  });
}

export async function loadSketch() {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };

      let transaction;
      try {
        transaction = db.transaction(STORE_NAME, "readonly");
        const request = transaction.objectStore(STORE_NAME).get(DOCUMENT_ID);
        request.onsuccess = () => finish(resolve, request.result || null);
        request.onerror = () => finish(reject, toPersistenceError(request.error, "Unable to restore the saved sketch.", "read"));
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to restore the saved sketch.", "read"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to restore the saved sketch.", "read"));
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to restore the saved sketch.", "read"));
      }
    });
  } catch (error) {
    throw toPersistenceError(error, "Unable to restore the saved sketch.", "unavailable");
  }
}

/** Attach current document-level fields to any scene save/recovery payload. */
export function withDocumentMetadata(payload, documentMetadata = {}) {
  if (!payload || typeof payload !== "object") return payload;
  return {
    ...payload,
    metadata: payload.metadata ?? documentMetadata?.metadata ?? {},
    extensions: payload.extensions ?? documentMetadata?.extensions ?? {},
    format: payload.format ?? documentMetadata?.format ?? "excalidraw",
  };
}

/** Build the record stored for the active autosaved document. Keep extension data
 * verbatim so Sketchizi metadata and unrelated vendor extensions survive reloads. */
export function buildSketchPersistenceRecord({ elements, appState, files, metadata = {}, extensions = {}, format = "excalidraw" } = {}, { clone = true } = {}) {
  // `clone: false` is only for callers that hand the record to IndexedDB in the same synchronous step: put()
  // copies the value itself, so a second deep copy of every element (and image) only made each save slower.
  const copy = clone ? structuredClone : (value) => value;
  return {
    id: DOCUMENT_ID,
    savedAt: Date.now(),
    format,
    metadata: metadata && typeof metadata === "object" && !Array.isArray(metadata) ? copy(metadata) : {},
    extensions: extensions && typeof extensions === "object" && !Array.isArray(extensions) ? copy(extensions) : {},
    elements: Array.isArray(elements) ? copy(elements) : [],
    // Snapshot mutable scene data before the asynchronous IndexedDB write begins.
    // Otherwise a caller editing the live arrays/objects can change the payload
    // after it has been prepared for persistence.
    files: files && typeof files === "object" ? copy(files) : {},
    appState: {
      viewBackgroundColor: appState?.viewBackgroundColor,
      scrollX: appState?.scrollX || 0,
      scrollY: appState?.scrollY || 0,
      zoom: appState?.zoom?.value || 1,
      gridModeEnabled: !!appState?.gridModeEnabled,
      currentItemFontFamily: newTextFontFamilyId(appState?.currentItemFontFamily) ?? DEFAULT_FONT_FAMILY_ID,
      gridSize: appState?.gridSize,
      gridStep: appState?.gridStep,
    },
  };
}

export function buildRecentSketchPersistenceRecord({ id, name, elements, appState, files, metadata = {}, extensions = {}, format } = {}) {
  if (!id) throw new PersistenceError("A recent file id is required.", "write");
  return {
    ...buildSketchPersistenceRecord({ elements, appState, files, metadata, extensions, format }),
    id,
    name: String(name || "Untitled drawing").trim() || "Untitled drawing",
  };
}

export async function saveSketch({ elements, appState, files, metadata = {}, extensions = {}, format = "excalidraw" }) {
  let db;
  try {
    db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };

      // put() below copies the record synchronously, so the live scene cannot change the payload afterwards.
      const record = buildSketchPersistenceRecord({ elements, appState, files, metadata, extensions, format }, { clone: false });

      let transaction;
      try {
        transaction = db.transaction(STORE_NAME, "readwrite");
        const request = transaction.objectStore(STORE_NAME).put(record, DOCUMENT_ID);
        request.onerror = () => finish(reject, toPersistenceError(request.error, "Unable to save the sketch locally.", "write"));
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to save the sketch locally.", "write"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to save the sketch locally.", "write"));
        transaction.oncomplete = () => finish(resolve, true);
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to save the sketch locally.", "write"));
      }
    });
  } catch (error) {
    throw toPersistenceError(error, "Unable to save the sketch locally.", "write");
  }
}

/* ---- the open tabs: one stored list, shared by every open window (see tabMerge.js) ---- */

const TABS_KEY = "canvas-tabs-manifest";
const REVS_KEY = "canvas-tabs-revisions";
const windowId = Math.random().toString(36).slice(2, 10);
let saveNumber = 0;
let knownTabs = new Map(); // id -> { rev, sign }: what this window last read from, or wrote to, the stored list
let otherTabs = new Map(); // id -> { rev, tab }: tabs of other windows, so that the list is not read for every save
let storedTabsRead = false;
let consumedLeaving = []; // last edits of closed windows that are in this window's tabs, but not stored yet
const tabsListeners = new Set();
const tellTabsListeners = (event) => { for (const listener of [...tabsListeners]) listener(event); };

/** Hears how every save of the open tabs went: { ok, error?, replaced? }, and { changedElsewhere } from other windows. */
export function onCanvasTabsSaved(listener) {
  tabsListeners.add(listener);
  return () => { tabsListeners.delete(listener); };
}

const otherWindows = typeof window !== "undefined" && typeof BroadcastChannel === "function" ? new BroadcastChannel("sketchizi-open-tabs") : null;
if (otherWindows) {
  otherWindows.onmessage = () => tellTabsListeners({ changedElsewhere: true });
  otherWindows.unref?.(); // in Node (tests) an open channel would keep the process alive
}

const leavingKey = (id) => `${CANVAS_TABS_BACKUP_KEY}:${id}`;

/**
 * The page is closing: a write to IndexedDB may not finish any more, so what is not stored yet is also written down at
 * once. The next page that opens puts it back (see loadCanvasTabs), also when the browser was closed in between.
 */
export function saveCanvasTabsPagehideBackup(tabs) {
  const signs = new Map(tabs.map((tab) => [tab.id, signTab(tab)]));
  const unsaved = tabs.filter((tab) => (tab.active && isCloudTab(tab)) || !sameSign(signs.get(tab.id), knownTabs.get(tab.id)?.sign));
  const removed = [...knownTabs.keys()].filter((id) => !signs.has(id));
  if (!unsaved.length && !removed.length) return false;
  const clean = prepareTabsForPersistence(unsaved);
  const write = (storage, list) => {
    storage.setItem(leavingKey(windowId), JSON.stringify({
      windowId, number: saveNumber, savedAt: Date.now(), tabs: list, removed,
      known: Object.fromEntries([...knownTabs].map(([id, { rev }]) => [id, rev])),
    }));
  };
  // Pictures are large and nearly always stored already; without them the text and the shapes still fit.
  const light = clean.map((tab) => (tab.snapshot ? { ...tab, snapshot: { ...tab.snapshot, files: {} } } : tab));
  for (const attempt of [() => write(localStorage, clean), () => write(localStorage, light), () => write(sessionStorage, light)]) {
    try { attempt(); return true; } catch { /* full or blocked: the next one, and the IndexedDB write still runs */ }
  }
  return false;
}

function readLeaving() {
  const found = [];
  for (const name of ["localStorage", "sessionStorage"]) {
    try {
      const storage = globalThis[name];
      for (let n = 0; n < storage.length; n += 1) {
        const key = storage.key(n);
        if (!key?.startsWith(`${CANVAS_TABS_BACKUP_KEY}:`)) continue;
        let record = null;
        try { record = JSON.parse(storage.getItem(key)); } catch { /* cut off: dropped with the others */ }
        found.push({ storage, key, record: Array.isArray(record?.tabs) ? record : null });
      }
    } catch { /* storage is blocked */ }
  }
  return found.sort((a, b) => (a.record?.savedAt || 0) - (b.record?.savedAt || 0));
}

/** This page did not close after all (it came back from the browser's page cache). */
export function forgetPagehideBackup() {
  for (const name of ["localStorage", "sessionStorage"]) { try { globalThis[name].removeItem(leavingKey(windowId)); } catch { /* blocked */ } }
}

/** Revisions of the stored tabs. A list written by an older version of the app has none of its own. */
const revsOf = (record, manifest) => (record && (!manifest || record.savedAt === manifest.savedAt)
  ? record.revs || {}
  : Object.fromEntries((manifest?.tabs || []).filter((tab) => tab?.id).map((tab) => [tab.id, `old.${manifest.savedAt || 0}`])));

async function readStoredTabs() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const store = transaction.objectStore(STORE_NAME);
      const manifest = store.get(TABS_KEY);
      const revs = store.get(REVS_KEY);
      transaction.oncomplete = () => resolve({
        tabs: Array.isArray(manifest.result?.tabs) ? manifest.result.tabs : null,
        revs: revsOf(revs.result, manifest.result || {}),
      });
      transaction.onerror = () => reject(toPersistenceError(transaction.error, "Unable to restore open canvases.", "read"));
      transaction.onabort = () => reject(toPersistenceError(transaction.error, "Unable to restore open canvases.", "read"));
    });
  } finally { try { db.close(); } catch {} }
}

export async function loadCanvasTabs() {
  let read = null;
  // One failed read must not look like "there are no tabs".
  for (const wait of [0, 150, 600]) {
    if (wait) await new Promise((resolve) => { setTimeout(resolve, wait); });
    try { read = await readStoredTabs(); break; } catch (error) { if (wait === 600) throw toPersistenceError(error, "Unable to restore open canvases.", "read"); }
  }
  storedTabsRead = true;
  knownTabs = new Map((read.tabs || []).filter((tab) => tab?.id).map((tab) => [tab.id, { rev: read.revs[tab.id], sign: signTab(tab) }]));
  let { tabs } = read;
  consumedLeaving = readLeaving();
  for (const { record } of consumedLeaving) {
    if (!record) continue;
    const merged = applyLeaving(tabs || [], read.revs, record);
    if (tabs || merged.tabs.length) tabs = merged.tabs;
    if (merged.replaced.length) await keepReplaced(merged.replaced).catch(() => {});
  }
  return tabs;
}

/** A version of a tab that lost against an edit in another window, as an entry of "Recently closed". One per tab and window. */
function replacedRecords(tabs, revs = {}) {
  return tabs.map((tab) => {
    const record = buildClosedTabRecord({ ...tab, name: `Other window: ${tab.name || "Untitled canvas"}` }, tab.snapshot);
    return record && { ...record, closedId: `closed-other-${tab.id}-${String(revs[tab.id] || "").split(".")[0]}`, originalId: "" };
  }).filter(Boolean);
}

async function keepReplaced(tabs) {
  const db = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      putReplaced(transaction.objectStore(STORE_NAME), replacedRecords(tabs));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { try { db.close(); } catch {} }
}

function putReplaced(store, records) {
  if (!records.length) return;
  const request = store.get(CLOSED_TABS_KEY);
  request.onsuccess = () => {
    const before = (request.result?.tabs || []).filter((item) => !records.some((record) => record.closedId === item?.closedId));
    store.put({ tabs: [...records, ...before], savedAt: Date.now() }, CLOSED_TABS_KEY);
  };
}

const CLOSED_TABS_KEY = "closed-tabs";
const seenClosed = new Set(); // entries this window has read or written: what it has not seen came from another window

/** Recently closed tabs ("local drafts"), newest first. Survives reloads. */
export async function loadClosedTabs() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(CLOSED_TABS_KEY);
      request.onsuccess = () => {
        const tabs = Array.isArray(request.result?.tabs) ? request.result.tabs : [];
        for (const item of tabs) if (item?.closedId) seenClosed.add(item.closedId);
        resolve(tabs);
      };
      request.onerror = () => reject(toPersistenceError(request.error, "Unable to restore recently closed canvases.", "read"));
    });
  } finally { try { db.close(); } catch {} }
}

export async function saveClosedTabs(records) {
  const tabs = structuredClone(prepareTabsForPersistence(
    (Array.isArray(records) ? records : []).map((record) => ({ ...record, id: record.closedId })),
  )).map(({ id: _id, ...record }) => record);
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(CLOSED_TABS_KEY);
      request.onsuccess = () => {
        const unseen = (request.result?.tabs || []).filter((item) => item?.closedId && !seenClosed.has(item.closedId));
        for (const item of tabs) seenClosed.add(item.closedId);
        store.put({ tabs: [...tabs, ...unseen], savedAt: Date.now() }, CLOSED_TABS_KEY);
      };
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(toPersistenceError(transaction.error, "Unable to save recently closed canvases.", "write"));
      transaction.onabort = () => reject(toPersistenceError(transaction.error, "Unable to save recently closed canvases.", "write"));
    });
  } finally { try { db.close(); } catch {} }
}

function putTabs(store, tabs, savedAt) {
  // Fast path: IndexedDB copies the sanitized tabs itself (one copy instead of three). Only a value it cannot
  // clone takes the per-tab degrade path, which keeps every tab's Todo items even if a snapshot must go.
  try {
    store.put({ tabs: sanitizeTabsForPersistence(tabs), savedAt }, TABS_KEY);
  } catch (error) {
    if (error?.name !== "DataCloneError") throw error;
    store.put({ tabs: prepareTabsForPersistence(tabs), savedAt }, TABS_KEY);
  }
}

/** Stores this window's tabs next to those of other windows. Resolves to true; every outcome also reaches onCanvasTabsSaved. */
let lastTabsSave = 0;
/** When the open tabs were last written to this browser, or 0. */
export const tabsSavedAt = () => lastTabsSave;

export async function saveCanvasTabs(tabs) {
  const savedAt = Date.now();
  saveNumber += 1;
  const rev = `${windowId}.${saveNumber}`;
  let db = null;
  try {
    db = await openDatabase();
    const plan = await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const fail = (error) => reject(toPersistenceError(error, "Unable to save open canvases.", "write"));
      let result = null;
      const write = (revs, stored) => {
        try {
          const ids = new Set([...tabs, ...stored].map((tab) => tab?.id));
          const freshId = storedTabsRead ? null : (tab) => { let id = `${tab.id}-kept`; while (ids.has(id)) id += "-2"; ids.add(id); return id; };
          const others = new Set(idsFromOthers({ revs, known: knownTabs, windowId }));
          const cache = new Map(stored.filter((tab) => others.has(tab?.id)).map((tab) => [tab.id, { rev: revs[tab.id], tab }]));
          result = planTabWrite({ tabs, revs, stored, known: knownTabs, windowId, rev, freshId });
          putTabs(store, result.tabs, savedAt);
          store.put({ revs: result.revs, savedAt }, REVS_KEY);
          putReplaced(store, replacedRecords(result.replaced, revs));
          result.cache = cache;
        } catch (error) { try { transaction.abort(); } catch {} fail(error); }
      };
      // The list itself holds every drawing, so it is only read when another window has written to it.
      const request = store.get(REVS_KEY);
      request.onsuccess = () => {
        const revs = request.result?.revs;
        const others = revs && idsFromOthers({ revs, known: knownTabs, windowId });
        if (others && storedTabsRead && others.every((id) => otherTabs.get(id)?.rev === revs[id])) { write(revs, others.map((id) => otherTabs.get(id).tab)); return; }
        try {
          const manifest = store.get(TABS_KEY);
          manifest.onsuccess = () => write(revsOf(request.result, manifest.result || {}), Array.isArray(manifest.result?.tabs) ? manifest.result.tabs : []);
        } catch (error) { try { transaction.abort(); } catch {} fail(error); }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () => fail(transaction.error);
    });
    knownTabs = plan.known;
    otherTabs = plan.cache;
    storedTabsRead = true;
    for (const { storage, key } of consumedLeaving.splice(0)) { try { storage.removeItem(key); } catch { /* blocked */ } }
    if (plan.changed.length) otherWindows?.postMessage(rev);
    lastTabsSave = savedAt;
    tellTabsListeners({ ok: true, changed: plan.changed, replaced: plan.replaced });
    return true;
  } catch (error) {
    const failure = toPersistenceError(error, "Unable to save open canvases.", "write");
    tellTabsListeners({ ok: false, error: failure });
    throw failure;
  } finally { try { db?.close(); } catch {} }
}

/** Stored versions of this window's tabs that another window has written, for tabs nobody edited here since. */
export async function readNewerTabs(tabs) {
  const { tabs: stored, revs } = await readStoredTabs();
  return (stored || []).filter((theirs) => {
    const mine = tabs.find((tab) => tab.id === theirs?.id);
    const base = knownTabs.get(theirs?.id);
    return mine && base && revs[mine.id] !== base.rev && !writtenBy(revs[mine.id], windowId) && !isCloudTab(theirs) && !isCloudTab(mine) && sameSign(signTab(mine), base.sign);
  }).map((tab) => ({ tab, accept: () => { knownTabs.set(tab.id, { rev: revs[tab.id], sign: signTab(tab) }); } }));
}

// Small emergency fallback. It is only used after IndexedDB fails, and may
// itself be unavailable or too small. The caller still receives the original
// IndexedDB failure so the UI can warn the user when neither storage works.
export function saveEmergencyBackup(payload) {
  try {
    localStorage.setItem(EMERGENCY_KEY, JSON.stringify({ ...payload, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function loadEmergencyBackup() {
  try {
    const raw = localStorage.getItem(EMERGENCY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearEmergencyBackup() {
  try { localStorage.removeItem(EMERGENCY_KEY); } catch {}
}

export async function saveRecentSketch({ id, name, elements, appState, files, metadata = {}, extensions = {}, format } = {}) {
  if (!id) throw new PersistenceError("A recent file id is required.", "write");
  let db;
  try {
    db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };
      try {
        const transaction = db.transaction(RECENT_STORE_NAME, "readwrite");
        const record = buildRecentSketchPersistenceRecord({ id, name, elements, appState, files, metadata, extensions, format });
        const request = transaction.objectStore(RECENT_STORE_NAME).put(record, id);
        request.onerror = () => finish(reject, toPersistenceError(request.error, "Unable to save this recent file.", "write"));
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to save this recent file.", "write"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to save this recent file.", "write"));
        transaction.oncomplete = () => finish(resolve, record);
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to save this recent file.", "write"));
      }
    });
  } catch (error) {
    throw toPersistenceError(error, "Unable to save this recent file.", "write");
  }
}

export async function loadRecentSketch(id) {
  let db;
  try {
    db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };
      try {
        const transaction = db.transaction(RECENT_STORE_NAME, "readonly");
        const request = transaction.objectStore(RECENT_STORE_NAME).get(id);
        request.onsuccess = () => finish(resolve, request.result || null);
        request.onerror = () => finish(reject, toPersistenceError(request.error, "Unable to open the recent file.", "read"));
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to open the recent file.", "read"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to open the recent file.", "read"));
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to open the recent file.", "read"));
      }
    });
  } catch (error) {
    throw toPersistenceError(error, "Unable to open the recent file.", "read");
  }
}

export async function deleteRecentSketch(id) {
  if (!id) return false;
  let db;
  try {
    db = await openDatabase();
    return await new Promise((resolve) => {
      let settled = false;
      const finish = (value) => { if (settled) return; settled = true; try { db.close(); } catch {} resolve(value); };
      try {
        const transaction = db.transaction(RECENT_STORE_NAME, "readwrite");
        transaction.objectStore(RECENT_STORE_NAME).delete(id);
        transaction.oncomplete = () => finish(true);
        transaction.onerror = () => finish(false);
        transaction.onabort = () => finish(false);
      } catch { finish(false); }
    });
  } catch { return false; }
}

export async function deleteDocument(id) {
  if (!id) return false;
  let db;
  try {
    db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };
      try {
        const transaction = db.transaction([STORE_NAME, RECENT_STORE_NAME], "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        const recentStore = transaction.objectStore(RECENT_STORE_NAME);
        const manifestRequest = store.get(TABS_KEY);
        manifestRequest.onsuccess = () => {
          const storedTabs = manifestRequest.result?.tabs;
          if (Array.isArray(storedTabs)) {
            const remainingTabs = storedTabs.filter(tab => tab?.id !== id);
            store.put({
              tabs: prepareTabsForPersistence(remainingTabs),
              savedAt: Date.now(),
            }, TABS_KEY);
            store.delete(REVS_KEY); // they no longer belong to it, so the next save reads the list again
          }
        };
        manifestRequest.onerror = () => finish(reject, toPersistenceError(manifestRequest.error, "Unable to delete this notebook.", "write"));
        store.delete(id);
        recentStore.delete(id);
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to delete this notebook.", "write"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to delete this notebook.", "write"));
        transaction.oncomplete = () => finish(resolve, true);
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to delete this notebook.", "write"));
      }
    });
  } catch (error) {
    throw toPersistenceError(error, "Unable to delete this notebook.", "write");
  }
}

export async function clearSketch() {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        try { db.close(); } catch {}
        fn(value);
      };

      try {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        const request = transaction.objectStore(STORE_NAME).delete(DOCUMENT_ID);
        request.onerror = () => finish(reject, toPersistenceError(request.error, "Unable to clear the saved sketch.", "write"));
        transaction.onerror = () => finish(reject, toPersistenceError(transaction.error, "Unable to clear the saved sketch.", "write"));
        transaction.onabort = () => finish(reject, toPersistenceError(transaction.error, "Unable to clear the saved sketch.", "write"));
        transaction.oncomplete = () => finish(resolve, true);
      } catch (error) {
        finish(reject, toPersistenceError(error, "Unable to clear the saved sketch.", "write"));
      }
    });
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// File System Access handles.
// FileSystemFileHandle objects are structured-cloneable, so IndexedDB is the
// supported place to keep them between sessions. Only the opaque handle is
// stored (never a path: browsers do not expose real paths). Permission must be
// re-checked/re-requested after a reload before the handle can be used.
// ---------------------------------------------------------------------------
async function withFileHandleStore(mode, run) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(FILE_HANDLE_STORE_NAME, mode);
      const store = transaction.objectStore(FILE_HANDLE_STORE_NAME);
      let result;
      const request = run(store);
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    try { db.close(); } catch {}
  }
}

export async function saveFileHandle(id, handle) {
  if (!id || !handle) return false;
  try {
    await withFileHandleStore("readwrite", (store) => store.put(handle, id));
    return true;
  } catch {
    return false;
  }
}

export async function loadFileHandle(id) {
  if (!id) return null;
  try {
    return (await withFileHandleStore("readonly", (store) => store.get(id))) || null;
  } catch {
    return null;
  }
}

export async function deleteFileHandle(id) {
  if (!id) return false;
  try {
    await withFileHandleStore("readwrite", (store) => store.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function loadAllFileHandles() {
  try {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(FILE_HANDLE_STORE_NAME, "readonly");
        const store = transaction.objectStore(FILE_HANDLE_STORE_NAME);
        const keysRequest = store.getAllKeys();
        const valuesRequest = store.getAll();
        transaction.oncomplete = () => {
          const keys = keysRequest.result || [];
          const values = valuesRequest.result || [];
          resolve(keys.map((key, index) => ({ id: key, handle: values[index] })));
        };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      try { db.close(); } catch {}
    }
  } catch {
    return [];
  }
}


// ---------------------------------------------------------------------------
// File System Access directory handles.
// Directory handles are structured-cloneable and therefore persistable in
// IndexedDB. As with file handles, browsers may require permission again after
// a reload before a directory is used.
// ---------------------------------------------------------------------------
async function withDirectoryHandleStore(mode, run) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(DIRECTORY_HANDLE_STORE_NAME, mode);
      const store = transaction.objectStore(DIRECTORY_HANDLE_STORE_NAME);
      let result;
      const request = run(store);
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => reject(request.error);
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    try { db.close(); } catch {}
  }
}

export async function saveDirectoryHandle(id, handle) {
  if (!id || !handle) return false;
  try {
    await withDirectoryHandleStore("readwrite", (store) => store.put(handle, id));
    return true;
  } catch {
    return false;
  }
}

export async function loadDirectoryHandle(id) {
  if (!id) return null;
  try {
    return (await withDirectoryHandleStore("readonly", (store) => store.get(id))) || null;
  } catch {
    return null;
  }
}

export async function deleteDirectoryHandle(id) {
  if (!id) return false;
  try {
    await withDirectoryHandleStore("readwrite", (store) => store.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function loadAllDirectoryHandles() {
  try {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(DIRECTORY_HANDLE_STORE_NAME, "readonly");
        const store = transaction.objectStore(DIRECTORY_HANDLE_STORE_NAME);
        const keysRequest = store.getAllKeys();
        const valuesRequest = store.getAll();
        transaction.oncomplete = () => {
          const keys = keysRequest.result || [];
          const values = valuesRequest.result || [];
          resolve(keys.map((key, index) => ({ id: key, handle: values[index] })));
        };
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      try { db.close(); } catch {}
    }
  } catch {
    return [];
  }
}

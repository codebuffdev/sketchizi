import { DEFAULT_FONT_FAMILY_ID, normalizeFontFamilyId } from "./features/canvas/fontFamilyDefaults.js";
import { prepareTabsForPersistence, sanitizeTabsForPersistence } from "./features/workspace/tabSnapshot.js";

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
      currentItemFontFamily: normalizeFontFamilyId(appState?.currentItemFontFamily) ?? DEFAULT_FONT_FAMILY_ID,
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

export function saveCanvasTabsPagehideBackup(tabs) {
  try {
    sessionStorage.setItem(CANVAS_TABS_BACKUP_KEY, JSON.stringify({
      tabs: prepareTabsForPersistence(tabs),
      savedAt: Date.now(),
    }));
  } catch {
    // The IndexedDB flush still runs when session storage is full or disabled.
  }
}

function readCanvasTabsPagehideBackup() {
  try {
    const backup = JSON.parse(sessionStorage.getItem(CANVAS_TABS_BACKUP_KEY));
    return Array.isArray(backup?.tabs) ? backup : null;
  } catch {
    return null;
  }
}

export async function loadCanvasTabs() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get("canvas-tabs-manifest");
      request.onsuccess = () => {
        const stored = request.result;
        const backup = readCanvasTabsPagehideBackup();
        if (backup && backup.savedAt > (stored?.savedAt ?? 0)) {
          resolve(backup.tabs);
        } else {
          resolve(Array.isArray(stored?.tabs) ? stored.tabs : null);
        }
      };
      request.onerror = () => reject(toPersistenceError(request.error, "Unable to restore open canvases.", "read"));
      transaction.onerror = () => reject(toPersistenceError(transaction.error, "Unable to restore open canvases.", "read"));
    });
  } finally { try { db.close(); } catch {} }
}

const CLOSED_TABS_KEY = "closed-tabs";

/** Recently closed tabs ("local drafts"), newest first. Survives reloads. */
export async function loadClosedTabs() {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(CLOSED_TABS_KEY);
      request.onsuccess = () => resolve(Array.isArray(request.result?.tabs) ? request.result.tabs : []);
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
      transaction.objectStore(STORE_NAME).put({ tabs, savedAt: Date.now() }, CLOSED_TABS_KEY);
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(toPersistenceError(transaction.error, "Unable to save recently closed canvases.", "write"));
      transaction.onabort = () => reject(toPersistenceError(transaction.error, "Unable to save recently closed canvases.", "write"));
    });
  } finally { try { db.close(); } catch {} }
}

export async function saveCanvasTabs(tabs) {
  const savedAt = Date.now();
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      // Fast path: IndexedDB copies the sanitized tabs itself (one copy instead of three). Only a value it cannot
      // clone takes the per-tab degrade path, which keeps every tab's Todo items even if a snapshot must go.
      try {
        store.put({ tabs: sanitizeTabsForPersistence(tabs), savedAt }, "canvas-tabs-manifest");
      } catch (error) {
        if (error?.name !== "DataCloneError") throw error;
        store.put({ tabs: prepareTabsForPersistence(tabs), savedAt }, "canvas-tabs-manifest");
      }
      transaction.oncomplete = () => resolve(true);
      transaction.onerror = () => reject(toPersistenceError(transaction.error, "Unable to save open canvases.", "write"));
      transaction.onabort = () => reject(toPersistenceError(transaction.error, "Unable to save open canvases.", "write"));
    });
  } finally { try { db.close(); } catch {} }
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
        const manifestRequest = store.get("canvas-tabs-manifest");
        manifestRequest.onsuccess = () => {
          const storedTabs = manifestRequest.result?.tabs;
          if (Array.isArray(storedTabs)) {
            const remainingTabs = storedTabs.filter(tab => tab?.id !== id);
            store.put({
              tabs: prepareTabsForPersistence(remainingTabs),
              savedAt: Date.now(),
            }, "canvas-tabs-manifest");
            saveCanvasTabsPagehideBackup(remainingTabs);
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

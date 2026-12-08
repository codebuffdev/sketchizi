/**
 * Tiny async key-value store with named object stores, used by the offline layer
 * (outbox of unsynced edits, read-through diagram cache, sync bookkeeping).
 *
 * IndexedDB in browsers; an in-memory implementation for tests and for browsers
 * where IndexedDB is blocked (private mode, storage disabled). The resilient
 * wrapper falls back to memory and reports `degraded` so the UI can warn that
 * queued changes will not survive a reload.
 */
export const OFFLINE_DB_NAME = "sketchizi-offline";
export const OFFLINE_DB_VERSION = 1;
export const STORES = Object.freeze({ OUTBOX: "outbox", DIAGRAMS: "diagrams", META: "meta" });

const clone = (value) => (value === undefined ? value : structuredClone(value));
const byKey = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export function createMemoryStore() {
  const stores = new Map();
  const bucket = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  };
  return {
    kind: "memory",
    async get(store, key) { return clone(bucket(store).get(key)); },
    async put(store, key, value) { bucket(store).set(key, clone(value)); },
    async delete(store, key) { bucket(store).delete(key); },
    async list(store, prefix = "") {
      return [...bucket(store).entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => ({ key, value: clone(value) }))
        .sort(byKey);
    },
    async clear(store) { bucket(store).clear(); },
  };
}

const promisify = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const transactionDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error("Offline storage transaction aborted."));
});

export function createIdbStore({
  indexedDB: idb = globalThis.indexedDB,
  keyRange = globalThis.IDBKeyRange,
  name = OFFLINE_DB_NAME,
  version = OFFLINE_DB_VERSION,
} = {}) {
  let dbPromise = null;
  const open = () => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!idb) { reject(new Error("IndexedDB is not available in this browser.")); return; }
      let request;
      try { request = idb.open(name, version); } catch (error) { reject(error); return; }
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const storeName of Object.values(STORES)) {
          if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // Another tab upgrading the schema must not be blocked by this connection.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error || new Error("Could not open offline storage."));
      request.onblocked = () => reject(new Error("Offline storage is blocked by another tab."));
    }).catch((error) => { dbPromise = null; throw error; });
    return dbPromise;
  };
  return {
    kind: "indexeddb",
    async get(store, key) {
      const db = await open();
      return promisify(db.transaction(store, "readonly").objectStore(store).get(key));
    },
    async put(store, key, value) {
      const db = await open();
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value, key);
      await transactionDone(tx);
    },
    async delete(store, key) {
      const db = await open();
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      await transactionDone(tx);
    },
    async list(store, prefix = "") {
      const db = await open();
      const objectStore = db.transaction(store, "readonly").objectStore(store);
      const range = prefix && keyRange ? keyRange.bound(prefix, `${prefix}\uffff`) : undefined;
      const rows = [];
      await new Promise((resolve, reject) => {
        const cursor = objectStore.openCursor(range);
        cursor.onsuccess = () => {
          const current = cursor.result;
          if (!current) { resolve(); return; }
          rows.push({ key: current.key, value: current.value });
          current.continue();
        };
        cursor.onerror = () => reject(cursor.error);
      });
      return rows;
    },
    async clear(store) {
      const db = await open();
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).clear();
      await transactionDone(tx);
    },
  };
}

const isUnavailable = (error) => {
  const name = String(error?.name || "");
  const message = String(error?.message || "").toLowerCase();
  return ["SecurityError", "InvalidStateError", "UnknownError", "NotSupportedError"].includes(name)
    || /not available|blocked|disabled|denied/.test(message);
};

/** IndexedDB first; permanently degrades to memory when it is unusable. Quota errors still propagate. */
export function createOfflineStore({ primary = createIdbStore(), fallback = createMemoryStore() } = {}) {
  let active = primary;
  const state = { degraded: false };
  const run = async (method, args) => {
    try {
      return await active[method](...args);
    } catch (error) {
      if (active === fallback || !isUnavailable(error)) throw error;
      active = fallback;
      state.degraded = true;
      return fallback[method](...args);
    }
  };
  return {
    get kind() { return active.kind; },
    get degraded() { return state.degraded; },
    get: (...args) => run("get", args),
    put: (...args) => run("put", args),
    delete: (...args) => run("delete", args),
    list: (...args) => run("list", args),
    clear: (...args) => run("clear", args),
  };
}

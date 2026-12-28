// Files kept in this browser ("Save in browser"). They have a database of their own, so nothing that autosaves, closes
// or restores tabs can touch them. A file is two records: what the list shows, and the tab itself.
const DB_NAME = "sketchizi-browser-files";
const META = "meta";
const CONTENT = "content";

let opening = null;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(META, { keyPath: "id" });
      request.result.createObjectStore(CONTENT);
    };
    request.onsuccess = () => {
      const db = request.result;
      const drop = () => { opening = null; };
      db.onversionchange = () => { db.close(); drop(); };
      db.onclose = drop;
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("The files in this browser are busy. Close other Sketchizi windows and try again."));
  }).catch((error) => { opening = null; throw error; });
  return opening;
}

/** Runs `work({ meta, content }, done, guard)` in one transaction; resolves to what `done` was given once it is stored. */
async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction([META, CONTENT], mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
    // An error inside a handler would only surface as "aborted".
    const guard = (step) => () => {
      try { step(); } catch (error) {
        reject(error);
        try { transaction.abort(); } catch { /* already over */ }
      }
    };
    guard(() => work({ meta: transaction.objectStore(META), content: transaction.objectStore(CONTENT) }, (value) => { result = value; }, guard))();
  });
}

/** Every file, last changed first: { id, name, type, about, createdAt, updatedAt }. */
export async function listBrowserFiles() {
  const files = await run("readonly", ({ meta }, done) => { const all = meta.getAll(); all.onsuccess = () => done(all.result); });
  return files.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const readBrowserFile = (id) => run("readonly", ({ content }, done) => { const one = content.get(id); one.onsuccess = () => done(one.result || null); });

export const createBrowserFile = (id, info, record, now = Date.now()) => run("readwrite", ({ meta, content }, done) => {
  meta.add({ ...info, id, createdAt: now, updatedAt: now });
  content.add(record, id);
  done(true);
});

/** Stores a newer version. Resolves to false, and stores nothing, when the file has been deleted. */
export const updateBrowserFile = (id, info, record, now = Date.now()) => run("readwrite", ({ meta, content }, done, guard) => {
  const before = meta.get(id);
  before.onsuccess = guard(() => {
    if (!before.result) { done(false); return; }
    meta.put({ ...before.result, ...info, updatedAt: now });
    content.put(record, id);
    done(true);
  });
});

export const renameBrowserFile = (id, name) => run("readwrite", ({ meta }, done) => {
  const before = meta.get(id);
  before.onsuccess = () => { if (before.result) meta.put({ ...before.result, name }); done(Boolean(before.result)); };
});

export const deleteBrowserFile = (id) => run("readwrite", ({ meta, content }) => { meta.delete(id); content.delete(id); });

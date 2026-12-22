/**
 * Last-moment copy of a cloud edit that was not in the outbox yet when the page went away.
 *
 * The outbox lives in IndexedDB, and neither an IndexedDB write nor a request started while a page is closing is
 * guaranteed to finish. localStorage is synchronous, so this copy is. The next page moves it into the outbox before
 * it reads the diagram; from there the usual replay and merge rules apply. One copy per account and diagram.
 */
import { entryKey } from "./outbox.js";

export const JOURNAL_PREFIX = "sketchizi.offline.unload.v1:";

export function createUnloadJournal({ outbox, storage = () => globalThis.localStorage, loadFiles = async () => ({}), now = () => Date.now() }) {
  const keyOf = (scope, diagramId) => JOURNAL_PREFIX + entryKey(scope, "save", diagramId);

  function put(entry) {
    if (!entry?.scope || !entry.diagramId || !entry.document) return false;
    const key = keyOf(entry.scope, entry.diagramId);
    const record = { ...entry, savedAt: now() };
    const write = (value) => { try { storage().setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
    if (write(record)) return true;
    // Too big for localStorage: images are the usual reason, and they have their own cache on this device.
    const { files, ...document } = record.document;
    return write({ ...record, document, fileIds: Object.keys(files || {}) });
  }

  function remove(scope, diagramId) {
    try { storage().removeItem(keyOf(scope, diagramId)); } catch { /* optional */ }
  }

  function keys() {
    try {
      const area = storage();
      return Array.from({ length: area.length }, (_, index) => area.key(index)).filter((key) => key?.startsWith(JOURNAL_PREFIX));
    } catch { return []; }
  }

  async function restore(key) {
    const raw = storage().getItem(key);
    if (!raw) return;
    let entry = null;
    try { entry = JSON.parse(raw); } catch { /* unreadable: dropped below */ }
    if (entry?.scope && entry.diagramId && entry.document) {
      const { savedAt, fileIds, ...save } = entry;
      const queued = await outbox.getSave(entry.scope, entry.diagramId);
      if (!queued || (queued.editedAt || 0) <= savedAt) {
        if (fileIds) save.document = { ...save.document, files: await loadFiles(entry, fileIds) };
        await outbox.recordSave(save);
      }
    }
    // Only now is it safe to forget. A newer copy written meanwhile stays.
    if (storage().getItem(key) === raw) storage().removeItem(key);
  }

  /** Moves the copies into the outbox. A copy that cannot be moved yet stays for the next attempt. */
  async function restoreAll({ skip = () => false } = {}) {
    for (const key of keys()) {
      if (skip(key.split("\u0001").pop())) continue;
      try { await restore(key); } catch { /* storage trouble: kept */ }
    }
  }

  return { put, remove, restoreAll };
}

// Without this a browser that runs low on disk space may throw away what sites have stored, drawings included.
const ASKED_KEY = "sketchizi.storage.asked";

/** Asks the browser, once, to keep what Sketchizi stores. Chrome and Safari decide by themselves; Firefox asks the person. */
export async function askToKeepStorage({ storage = globalThis.navigator?.storage, memory = globalThis.localStorage } = {}) {
  try {
    if (!storage?.persist || memory.getItem(ASKED_KEY)) return;
    memory.setItem(ASKED_KEY, "1");
    if (!(await storage.persisted())) await storage.persist();
  } catch { /* storage blocked: nothing to protect */ }
}

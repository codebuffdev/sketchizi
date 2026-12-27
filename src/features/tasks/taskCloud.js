/**
 * Keeps the task list of a signed-in person in their account, so another device has it too.
 *
 *   read   when the app opens and when the tab is looked at again. Never on a timer: a question every few
 *          seconds from every open tab would keep the database from ever going to sleep.
 *   write  a few seconds after the last change, and at once when the tab is left.
 *
 * Every write starts from what is saved there now (see taskSync.js), and the server refuses it when another
 * device was quicker; then the two are merged and it is tried again.
 *
 * One browser can be used by several people. The list on screen has an owner; when somebody else signs in it
 * is put aside under its owner's name, together with what it has not sent yet, and waits for them there.
 */
import { getOfflineLayer } from "../offline/runtime.js";
import { mergeTaskPayloads } from "../offline/taskMerge.js";
import { syncTasks } from "../offline/taskSync.js";
import { workspaceTransport } from "../workspace/workspaceClient.js";
import { isDeviceOnlyChosen, resolveRemoteTarget } from "../../services/storage/storageTargets.js";
import { normalizeEdges, normalizeTasks } from "./taskModel.js";
import { taskStore } from "./taskStore.js";

const BASE_KEY = "sketchizi.tasks.cloudBase.v1:";
const ASIDE_KEY = "sketchizi.tasks.aside.v1:";
const WRITE_AFTER_MS = 4000;
const WRITE_AT_LATEST_MS = 20000;
const READ_GAP_MS = 30000;
const RETRY_MS = [5000, 15000, 30000, 60000, 120000, 300000];
const MAX_ROUNDS = 4;

const EMPTY = Object.freeze({ tasks: [], edges: [] });
const stop = (code) => Object.assign(new Error(code), { code });
const isList = (value) => Array.isArray(value?.tasks) && Array.isArray(value?.edges);
const tidy = (value) => { const tasks = normalizeTasks(value.tasks); return { tasks, edges: normalizeEdges(value.edges, tasks) }; };

/**
 * status: "off" (signed out, own database, or a server without task saving) | "saved" | "waiting" (changes not
 * sent yet) | "saving" | "too-large" | "refused"
 */
export function createTaskCloud({
  store, api, storage, account, isOnline = () => true, lock = (fn) => fn(), now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id),
}) {
  let status = "off";
  let running = null;
  let again = false;
  let timer = null;
  let firstChangeAt = 0;
  let failures = 0;
  let lastReadAt = -Infinity;
  let lastAccount = null;
  let placing = false;
  let list = store.getState();
  const listeners = new Set();
  const publish = (next) => { if (next !== status) { status = next; listeners.forEach((listener) => listener()); } };

  const read = (key) => { try { return JSON.parse(storage.getItem(key) || "null"); } catch { return null; } };
  const write = (key, value) => { try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };
  const forget = (key) => { try { storage.removeItem(key); } catch { /* optional */ } };
  const owner = () => store.getState().meta.owner;
  const text = ({ tasks, edges }) => JSON.stringify({ tasks, edges });
  // As it looks after a trip through the server, so that comparing the two finds real differences only.
  const current = () => JSON.parse(text(store.getState()));
  /** Not a change made by the person, so it does not have to be sent. */
  const place = (next, id) => { placing = true; try { return store.actions.applyList(next, id); } finally { placing = false; } };

  /** Makes the list on screen the one of `id`. False when the other person's list could not be put aside safely. */
  function takeOver(id) {
    const before = owner();
    if (before === id) return true;
    const aside = read(ASIDE_KEY + id);
    // What was last in step belongs to the list that was put aside. Without that list it must go:
    // an empty list next to it would read as "deleted everything".
    if (!isList(aside)) forget(BASE_KEY + id);
    if (!before) {
      // Nobody's list yet: these tasks were made before signing in, and join the account.
      place(isList(aside) ? mergeTaskPayloads({ local: current(), remote: tidy(aside) }).merged : current(), id);
      return true;
    }
    if (!write(ASIDE_KEY + before, current())) return false;
    if (place(isList(aside) ? tidy(aside) : EMPTY, id)) forget(ASIDE_KEY + id);
    return true;
  }

  async function run(id) {
    const same = () => { if (account() !== id || owner() !== id) throw stop("account_changed"); };
    for (let round = 1; ; round += 1) {
      let revision = 0;
      try {
        await syncTasks({
          remote: {
            load: async () => {
              const answer = await api.loadTasks();
              if (!isList(answer) || !Number.isInteger(answer.revision)) throw stop("not_offered");
              if (answer.account !== id) throw stop("account_changed");
              same();
              revision = answer.revision;
              return tidy(answer);
            },
            save: async (merged) => {
              publish("saving");
              await api.saveTasks(revision, { account: id, ...merged });
            },
          },
          local: { load: async () => current(), save: async (merged) => place(merged) },
          baseStore: {
            // Nothing saved there although something was: the account was emptied, not every task deleted.
            get: async () => { const base = revision ? read(BASE_KEY + id) : null; return isList(base) ? base : null; },
            set: async (merged) => { write(BASE_KEY + id, merged); },
          },
        });
        return;
      } catch (error) {
        if (error?.status !== 409 || error.code !== "revision_conflict" || round === MAX_ROUNDS) throw error;
      }
    }
  }

  const clear = () => { if (timer) clearTimer(timer); timer = null; };
  const later = (ms) => { clear(); timer = setTimer(() => { timer = null; sync(); }, ms); };

  function failed(error) {
    const code = error?.code;
    // An older server, or a sign-in that ended: nothing to say, the tasks are on this device as before.
    if (code === "not_offered" || error?.status === 404 || error?.status === 401) { publish("off"); return; }
    if (code === "account_changed") { publish("off"); return; }
    if (error?.status === 413) { publish("too-large"); return; }
    if (error?.status === 400) { publish("refused"); return; }
    publish("waiting");
    if (!isOnline()) return;   // coming back online checks again
    later(RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]);
    failures += 1;
  }

  function sync() {
    if (running) { again = true; return running; }
    clear();
    const id = account();
    if (!id) { publish("off"); return Promise.resolve(); }
    if (!isOnline()) { publish("waiting"); return Promise.resolve(); }
    firstChangeAt = 0;
    running = Promise.resolve(lock(async () => {
      if (account() !== id) throw stop("account_changed");
      if (!takeOver(id)) throw Object.assign(stop("no_room"), { status: 413 });
      await run(id);
    })).then(() => {
      failures = 0;
      lastReadAt = now();
      publish("saved");
    }, failed).finally(() => {
      running = null;
      // Changed while the request was under way: that change is in the list, but not in what was sent.
      if (again) { again = false; changed(); }
    });
    return running;
  }

  function changed() {
    if (!account()) return;
    if (status !== "off") publish("waiting");
    if (running) { again = true; return; }
    const at = now();
    firstChangeAt = firstChangeAt || at;
    later(Math.max(0, Math.min(WRITE_AFTER_MS, firstChangeAt + WRITE_AT_LATEST_MS - at)));
  }

  store.subscribe(() => {
    const next = store.getState();
    const before = list;
    if (next.tasks === before.tasks && next.edges === before.edges) return;
    list = next;
    // Another tab's running timer makes this one read the same list again and again. That is not a change.
    if (!placing && text(next) !== text(before)) changed();
  });

  return {
    /** The app opened, came back into view or online, or somebody signed in or out. */
    check() {
      const id = account();
      const waiting = timer !== null || status === "waiting";
      if (id !== lastAccount || waiting || now() - lastReadAt >= READ_GAP_MS) { lastAccount = id; failures = 0; return sync(); }
      return Promise.resolve();
    },
    /** The tab is being left: what waits goes now. */
    saveNow() { return timer !== null ? sync() : running || Promise.resolve(); },
    status: () => status,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

const browser = typeof window !== "undefined";
export const taskCloud = createTaskCloud({
  store: taskStore,
  api: workspaceTransport,
  storage: {
    getItem: (key) => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
    removeItem: (key) => window.localStorage.removeItem(key),
  },
  // Their own database keeps tasks another way (startOfflineSync.js), and This Device means this device.
  account: () => (browser && resolveRemoteTarget().kind === "cloud" && !isDeviceOnlyChosen() ? getOfflineLayer().identity() : null),
  isOnline: () => navigator.onLine !== false,
  // One tab at a time; the others wait their turn.
  lock: (fn) => (navigator.locks?.request ? navigator.locks.request("sketchizi-task-cloud", fn) : fn()),
});

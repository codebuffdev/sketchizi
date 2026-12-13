// Tiny external stores connecting the vanilla editor mirror to React (dock + slash menu).
// Snapshots are immutable objects, so useSyncExternalStore sees a new reference only when something changed.

function createStore(initial) {
  let state = initial;
  const listeners = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === "function" ? patch(state) : { ...state, ...patch };
      if (shallowEqual(state, next)) return;
      state = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}

function shallowEqual(a, b) {
  const ak = Object.keys(a), bk = Object.keys(b);
  return ak.length === bk.length && ak.every((key) => a[key] === b[key]);
}

export const IDLE_SELECTION = Object.freeze({ editing: false, elementId: null, start: 0, end: 0, text: "", version: 0 });

/** What the dock needs to know about the open editor: which node, and the highlighted range. */
export const selectionStore = createStore(IDLE_SELECTION);

export const IDLE_SLASH = Object.freeze({ open: false, items: [], active: 0, rect: null, query: "" });
export const slashStore = createStore(IDLE_SLASH);

/** Set by the mounted editor so the dock can route range edits through the live model. null when not editing. */
export const editorBridge = { session: null };

export const RICH_CHANGED_EVENT = "sketchizi:rich-changed";
export const notifyRichChanged = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(RICH_CHANGED_EVENT)); };

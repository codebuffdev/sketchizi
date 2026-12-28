import { useSyncExternalStore } from "react";

// Whether grammar is checked, what the user chose to ignore, and how the checker is doing. Kept on this device.
const ENABLED_KEY = "sketchizi:grammar-check";
const IGNORED_KEY = "sketchizi:grammar-ignored";
const MAX_IGNORED = 2000;

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage can be blocked */ } };

/** The checker is an 8 MB download, so a phone or a connection that saves data only gets it when asked for. */
function onByDefault() {
  if (typeof window === "undefined") return false;
  return !navigator.connection?.saveData && !window.matchMedia?.("(pointer: coarse) and (max-width: 760px)").matches;
}
function readIgnored() {
  try { const list = JSON.parse(read(IGNORED_KEY) || "[]"); return Array.isArray(list) ? list : []; } catch { return []; }
}

const stored = read(ENABLED_KEY);
/** `status`: "idle" | "loading" | "ready" | "failed" */
let state = { enabled: stored === null ? onByDefault() : stored === "on", status: "idle", ignored: new Set(readIgnored()) };
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };

export const getWritingSettings = () => state;
export const subscribeWritingSettings = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export const isWritingCheckSupported = () => typeof window !== "undefined" && Boolean(window.CSS?.highlights) && typeof window.Highlight !== "undefined" && typeof Worker !== "undefined";
/** A Notebook's spelling is checked here, because the browser underlines every name from code. Without the checker the browser does it. */
const ownSpelling = () => state.enabled && state.status !== "failed" && isWritingCheckSupported();
export const useOwnSpelling = () => useSyncExternalStore(subscribeWritingSettings, ownSpelling, () => false);

/** Turning it off also forgets what was ignored. */
export function setGrammarEnabled(enabled) {
  write(ENABLED_KEY, enabled ? "on" : "off");
  if (!enabled) write(IGNORED_KEY, null);
  set({ enabled, ...(enabled ? {} : { ignored: new Set() }) });
}
export function ignoreIssue(key) {
  const ignored = new Set([...state.ignored, key].slice(-MAX_IGNORED));
  write(IGNORED_KEY, JSON.stringify([...ignored]));
  set({ ignored });
}
export const setGrammarStatus = (status) => { if (state.status !== status) set({ status }); };

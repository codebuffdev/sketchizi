import { useSyncExternalStore } from "react";

/**
 * The small window that stays above other tabs and programs (Document Picture-in-Picture). Chrome, Edge and Firefox have
 * it. It only opens on a click, closes with the tab, and is never smaller than 240 × 52 under the browser's own strip.
 */
const KEY = "sketchizi.timer.float";
const SIZE = { width: 240, height: 52 };
const listeners = new Set();
let current = null;
const say = () => listeners.forEach((listener) => listener());
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export const canFloat = () => Boolean(globalThis.documentPictureInPicture) && window.top === window;

const readChoice = () => { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } };
let onStart = readChoice();
/** Whether the timer floats by itself when it is started. */
export const floatsOnStart = () => onStart;
export function setFloatsOnStart(on) {
  onStart = on;
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* chosen until the page closes */ }
  say();
}

/** Opens the window. Must be called from a click; without one, or where the browser refuses, nothing happens. */
export async function openFloat() {
  if (!canFloat() || current) return;
  try {
    const opened = await window.documentPictureInPicture.requestWindow({ ...SIZE, disallowReturnToOpener: true });
    opened.addEventListener("pagehide", () => { if (current === opened) { current = null; say(); } });
    current = opened;
    say();
  } catch { /* switched off in the browser, or too long after the click */ }
}
export const closeFloat = () => current?.close();

export const useFloatWindow = () => useSyncExternalStore(subscribe, () => current);
export const useFloatsOnStart = () => useSyncExternalStore(subscribe, floatsOnStart);

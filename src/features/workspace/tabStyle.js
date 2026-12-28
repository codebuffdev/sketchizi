// How the open tabs are shown: "bar" (one joined bar), "button" (the open tab and a list) or "side" (a list down the left).
// Kept on this device.
import { useSyncExternalStore } from "react";

const STYLE_KEY = "sketchizi.tabs.style";
const SIDE_KEY = "sketchizi.tabs.sideOpen";
// Too little room for the list beside the page, on its own or next to the AI panel: it starts closed and opens over the page.
const NARROW = "(max-width: 899.98px)";
const NARROW_WITH_AI = "(max-width: 1439.98px)";

export const TAB_STYLES = [["bar", "Bar"], ["button", "Button"], ["side", "Side list"]];

const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage can be blocked */ } };
const media = (query) => (typeof window === "undefined" ? null : window.matchMedia?.(query));

/** The installed app's title bar has always been the button with a list; a browser tab starts with the bar. */
export function resolveTabStyle(stored, installed) {
  return TAB_STYLES.some(([id]) => id === stored) ? stored : installed ? "button" : "bar";
}

const narrowQuery = media(NARROW);
const narrowAiQuery = media(NARROW_WITH_AI);
let aiOpen = false;
const isNarrow = () => Boolean(narrowQuery?.matches || (aiOpen && narrowAiQuery?.matches));
let wideOpen = read(SIDE_KEY) !== "0";
let state = {
  style: resolveTabStyle(read(STYLE_KEY), media("(display-mode: browser)")?.matches === false),
  narrow: Boolean(narrowQuery?.matches),
  sideOpen: !narrowQuery?.matches && wideOpen,
};
const listeners = new Set();
const set = (patch) => { state = { ...state, ...patch }; listeners.forEach((listener) => listener()); };
const measure = () => {
  const narrow = isNarrow();
  if (narrow !== state.narrow) set({ narrow, sideOpen: !narrow && wideOpen });
};
narrowQuery?.addEventListener?.("change", measure);
narrowAiQuery?.addEventListener?.("change", measure);
export function setAiPanelBeside(open) { aiOpen = open; measure(); }

export const getTabStyle = () => state;
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const useTabStyle = () => useSyncExternalStore(subscribe, getTabStyle, getTabStyle);

export function setTabStyle(style) {
  write(STYLE_KEY, style);
  if (style === "side" && !state.narrow) { wideOpen = true; write(SIDE_KEY, "1"); }
  set({ style, sideOpen: !state.narrow && wideOpen });
}
export function setSideOpen(sideOpen) {
  if (!state.narrow) { wideOpen = sideOpen; write(SIDE_KEY, sideOpen ? "1" : "0"); }
  set({ sideOpen });
}

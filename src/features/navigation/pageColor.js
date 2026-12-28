// The background of the tabs that are not a drawing (Notebook, Brainstorming, Network, To-do). A drawing keeps its own
// colour in its file; this one is kept on this device, once for dark and once for light.
import { useSyncExternalStore } from "react";
import { channels, luminance, normalizeCanvasHex } from "./appearanceModel.js";

const KEY = "sketchizi.page-color";
const DARKEST_LIGHT = 0.82, LIGHTEST_DARK = 0.2; // beyond these the text on it is hard to read

/** The nearest colour that the theme's text can be read on. */
export function readablePageColor(hex, isDark) {
  const now = luminance(hex);
  if (isDark ? now <= LIGHTEST_DARK : now >= DARKEST_LIGHT) return hex.toLowerCase();
  const mix = isDark ? (value) => value * LIGHTEST_DARK / now : (value) => 255 - (255 - value) * (1 - DARKEST_LIGHT) / (1 - now);
  return `#${channels(hex).map((value) => Math.round(mix(value)).toString(16).padStart(2, "0")).join("")}`;
}

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
    const color = (name) => (typeof saved[name] === "string" && normalizeCanvasHex(saved[name])) || null;
    return { dark: color("dark"), light: color("light") };
  } catch { return { dark: null, light: null }; }
}

let state = read();
const listeners = new Set();
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const usePageColors = () => useSyncExternalStore(subscribe, () => state, () => state);

/** `null` goes back to each tab's own background. */
export function setPageColor(hex, isDark) {
  state = { ...state, [isDark ? "dark" : "light"]: hex && readablePageColor(hex, isDark) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage can be blocked */ }
  listeners.forEach((listener) => listener());
}

/** The stylesheet (styles/page-color.css) does the rest. */
export function paintPageColor(color, root = document.documentElement) {
  root.toggleAttribute("data-page-color", Boolean(color));
  if (color) root.style.setProperty("--page-color", color); else root.style.removeProperty("--page-color");
}

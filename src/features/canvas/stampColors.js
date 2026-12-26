import { STAMP_FILL, STAMP_KINDS } from "./stamps.js";

/** The color each kind of stamp was given last, on this device. Read by the dock menu, the pointer and the next stamp. */
const KEY = "sketchizi.stampColors.v1";
const isColor = (value) => /^#[0-9a-f]{6}$/i.test(value);

export function sanitizeStampColors(raw) {
  return Object.freeze(Object.fromEntries(STAMP_KINDS.map((kind) => [kind, isColor(raw?.[kind]) ? raw[kind].toLowerCase() : STAMP_FILL[kind]])));
}

function load() {
  try { return sanitizeStampColors(JSON.parse(globalThis.localStorage?.getItem(KEY) || "null")); } catch { return sanitizeStampColors(null); }
}

let colors = load();
const listeners = new Set();
export const getStampColors = () => colors;
export const subscribeStampColors = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

export function setStampColor(kinds, color) {
  if (!isColor(color)) return;
  colors = sanitizeStampColors({ ...colors, ...Object.fromEntries(kinds.map((kind) => [kind, color])) });
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(colors)); } catch { /* a full or blocked storage only forgets the choice */ }
  listeners.forEach((listener) => listener());
}

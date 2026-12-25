// How wide the left side of a studio is, in percent of the window, for this browser. Until someone drags the line the
// stylesheet decides, which is what `null` stands for.
export const STUDIO_LEFT_MIN = 15;
export const STUDIO_LEFT_MAX = 85;
const keyOf = (name) => `sketchizi.${name}.leftShare`;
const local = () => (typeof window === "undefined" ? null : window.localStorage);

export function clampStudioShare(value) {
  const n = Number(value);
  if (value == null || value === "" || !Number.isFinite(n)) return null;
  return Math.round(Math.max(STUDIO_LEFT_MIN, Math.min(STUDIO_LEFT_MAX, n)) * 100) / 100;
}

export function loadStudioShare(name, storage) {
  try { return clampStudioShare((storage || local())?.getItem(keyOf(name))); } catch { return null; }
}

export function saveStudioShare(name, share, storage) {
  try {
    const store = storage || local();
    if (share == null) store?.removeItem(keyOf(name)); else store?.setItem(keyOf(name), String(share));
  } catch { /* storage can be blocked: the width still applies until the studio is closed */ }
}

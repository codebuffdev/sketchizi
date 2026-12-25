// Width of the outline beside the Markdown page, for this browser. Until someone drags the line the stylesheet decides
// (it follows the window), which is what `null` stands for.
export const OUTLINE_MIN = 150;
export const OUTLINE_MAX = 480;
export const OUTLINE_SHARE = 0.45; // the page always keeps more than half; the same number is in markdown-tab.css
export const OUTLINE_STORAGE_KEY = "sketchizi.markdown.outlineWidth";

export function clampOutlineWidth(value, room = Infinity) {
  const n = Math.round(Number(value));
  if (value == null || !Number.isFinite(n)) return null;
  return Math.max(OUTLINE_MIN, Math.min(OUTLINE_MAX, Math.floor(room * OUTLINE_SHARE), n));
}

export function loadOutlineWidth(storage = typeof window === "undefined" ? null : window.localStorage) {
  try { return clampOutlineWidth(storage?.getItem(OUTLINE_STORAGE_KEY)); } catch { return null; }
}

export function saveOutlineWidth(width, storage = typeof window === "undefined" ? null : window.localStorage) {
  try {
    if (width == null) storage?.removeItem(OUTLINE_STORAGE_KEY);
    else storage?.setItem(OUTLINE_STORAGE_KEY, String(width));
  } catch { /* storage can be blocked: the width still applies until the tab is closed */ }
}

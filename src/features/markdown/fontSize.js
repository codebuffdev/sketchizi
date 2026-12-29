// Base text size for the Markdown page. Headings, code, tables and the source pane are all sized from it
// (em / calc in markdown-tab.css), so changing this one number rescales the whole document in proportion.
export const MD_FONT_DEFAULT = 17;
export const MD_FONT_MIN = 10;
export const MD_FONT_MAX = 48;
export const MD_FONT_PRESETS = [14, 17, 20, 25, 32];
export const MD_FONT_STORAGE_KEY = "sketchizi.markdown.fontSize";

// Heading sizes as multiples of the base size (mirrors `.mdt-paper h1..h6` in markdown-tab.css).
export const MD_HEADING_SCALE = { h1: 2.2, h2: 1.45, h3: 1.2, h4: 1.08, h5: 1, h6: 1 };

export function clampFontSize(value, fallback = MD_FONT_DEFAULT) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MD_FONT_MAX, Math.max(MD_FONT_MIN, n));
}

export function headingSizes(base) {
  const size = clampFontSize(base);
  return Object.fromEntries(Object.entries(MD_HEADING_SCALE).map(([tag, scale]) => [tag, Math.round(size * scale * 10) / 10]));
}

export function loadFontSize(storage = typeof window === "undefined" ? null : window.localStorage) {
  try {
    const raw = storage?.getItem(MD_FONT_STORAGE_KEY);
    return raw == null ? MD_FONT_DEFAULT : clampFontSize(raw);
  } catch { return MD_FONT_DEFAULT; }
}

export function saveFontSize(size, storage = typeof window === "undefined" ? null : window.localStorage) {
  try {
    if (clampFontSize(size) === MD_FONT_DEFAULT) storage?.removeItem(MD_FONT_STORAGE_KEY);
    else storage?.setItem(MD_FONT_STORAGE_KEY, String(clampFontSize(size)));
  } catch { /* storage can be blocked: the size still applies for this session */ }
}

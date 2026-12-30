export const RECENT_CUSTOM_COLORS_KEY = "sketchizi.recentCustomColors";
export const MAX_RECENT_CUSTOM_COLORS = 3;
export const RECENT_CUSTOM_COLORS_EVENT = "sketchizi:recent-custom-colors";
const HEX_RE = /^#[0-9a-f]{6}$/i;

export const isHexColor = (value) => HEX_RE.test(String(value || ""));

export function normalizeRecentCustomColors(value, max = MAX_RECENT_CUSTOM_COLORS) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of value) {
    if (!isHexColor(entry)) continue;
    const color = String(entry).toLowerCase();
    if (seen.has(color)) continue;
    seen.add(color);
    out.push(color);
    if (out.length >= max) break;
  }
  return out;
}

export function readRecentCustomColors() {
  try {
    return normalizeRecentCustomColors(JSON.parse(localStorage.getItem(RECENT_CUSTOM_COLORS_KEY) || "[]"));
  } catch {
    return [];
  }
}

export function writeRecentCustomColors(colors) {
  try { localStorage.setItem(RECENT_CUSTOM_COLORS_KEY, JSON.stringify(colors)); } catch {}
}

/** Newest first, without duplicates, no more than `max`. A preset is never stored: it has its own place. */
export function addRecentCustomColor(current, color, { presets = [], max = MAX_RECENT_CUSTOM_COLORS } = {}) {
  if (!isHexColor(color)) return current;
  const next = String(color).toLowerCase();
  if (current[0] === next || presets.some((preset) => String(preset).toLowerCase() === next)) return current;
  return normalizeRecentCustomColors([next, ...current], max);
}

/**
 * One visit to a colour picker. It reports every shade the pointer passes; only the last one is kept, when it closes.
 */
export function createPickSession(save) {
  let last = null;
  return {
    pick: (color, presets) => { last = { color, presets }; },
    end: () => { const done = last; last = null; if (done) save(done.color, done.presets); },
  };
}

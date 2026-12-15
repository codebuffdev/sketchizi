// Remembers the last text / background colour picked in the Markdown tab so Ctrl+Shift+H can re-apply it.
// Kept out of MarkdownTab.jsx on purpose: the tab itself stores no preferences (see tests/markdown-minimap.test.js).

const KEY = "sketchizi.markdown.lastColor";
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** The saved { tc?, bg? } patch, or null when nothing valid is stored. */
export function loadLastColor() {
  try {
    const saved = JSON.parse(store()?.getItem(KEY) || "null");
    return saved && (typeof saved.tc === "string" || typeof saved.bg === "string") ? saved : null;
  } catch { return null; }
}

export function saveLastColor(patch) {
  try { store()?.setItem(KEY, JSON.stringify(patch)); } catch { /* storage unavailable: remembered for this session only */ }
}

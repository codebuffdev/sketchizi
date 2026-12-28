export const MAX_TAB_LABEL_CHARACTERS = 20;

/**
 * Display-only truncation for tab labels (20 visible characters). The stored tab name is never
 * changed; callers keep the full name for state, persistence and tooltips.
 * Counts user-perceived code points so emoji are not split in half.
 */
export function getTabDisplayName(name, limit = MAX_TAB_LABEL_CHARACTERS) {
  const text = typeof name === "string" ? name : String(name ?? "");
  const characters = Array.from(text);
  if (characters.length <= limit) return text;
  return characters.slice(0, limit).join("");
}

/** Return an already-open canvas tab with the same normalized name. */
export function findDuplicateTabName(tabs, name, excludeId = null) {
  const normalized = String(name ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();
  if (!normalized) return null;
  return (Array.isArray(tabs) ? tabs : []).find((tab) =>
    tab && !tab.isTodoTab && tab.id !== excludeId
    && String(tab.name ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase() === normalized
  ) || null;
}

/**
 * Brainstorming was called "Thinking Board" and Notebook was called "Markdown": an old automatic name reads as the new
 * one. Names someone typed stay.
 */
export const currentName = (name) => (typeof name === "string" ? name.replace(/^Thinking Board (\d+)$/, "Brainstorm $1").replace(/^Markdown (\d+)$/, "Notebook $1") : name);

const CONTENT_KEY = { thinking: "thinkingBoard", markdown: "markdownDoc" };

/** The tab under another name; a board or page keeps the name as its title too. */
export function withTabName(tab, name) {
  const key = CONTENT_KEY[tab?.type] || CONTENT_KEY[tab?.mode];
  return { ...tab, name, ...(key && tab[key] ? { [key]: { ...tab[key], title: name } } : {}) };
}

/** A stored or cloud tab with that name brought up to date, on the tab and on its board or page (they are kept the same). */
export function withCurrentName(tab) {
  const key = CONTENT_KEY[tab?.type] || CONTENT_KEY[tab?.mode];
  if (!key) return tab;
  const name = currentName(tab.name);
  const title = currentName(tab[key]?.title);
  if (name === tab.name && title === tab[key]?.title) return tab;
  return { ...tab, name, ...(tab[key] ? { [key]: { ...tab[key], title } } : {}) };
}

/**
 * What a tab is called on screen. Storyboards were shipped as "Frames" (`type`/`mode` "frames" stays the stored
 * identifier so saved and cloud files keep loading), so an old auto-named "Frames 3" tab reads "Storyboard 3".
 */
export function getTabLabel(tab) {
  const name = typeof tab?.name === "string" ? tab.name : String(tab?.name ?? "");
  const isStoryboard = tab?.type === "frames" || tab?.mode === "frames";
  return isStoryboard ? name.replace(/^Frames (\d+)$/, "Storyboard $1") : name;
}

// Data for the "Open from Notion" picker: pinned pages, recently opened pages (both kept in this browser), filters,
// rows and small formatting helpers. Pure functions plus two tiny localStorage stores; no React.
//
// Notion's API has no favourites and no "shared with me" list, so:
//   - Favorites are pages pinned in Sketchizi (the star on a row).
//   - "Shared with Me" lists every page the Notion connection can open, newest edit first.
//   - "Database" marks a page that is a row of a Notion database (database rows open like any page).

export const FILTERS = [
  { id: "recent", label: "All Recent" },
  { id: "favorites", label: "Favorites" },
  { id: "pages", label: "Pages" },
  { id: "databases", label: "Databases" },
  { id: "shared", label: "Shared with Me" },
];

const PINNED_KEY = "sketchizi.notion.pinnedPages";
const OPENED_KEY = "sketchizi.notion.recentlyOpened";
const MAX_PINNED = 30;
const MAX_OPENED = 20;

// Page links from every Notion domain: notion.so, www.notion.so, app.notion.com, notion.com, <team>.notion.site.
// The page id is the last 32-hex (or dashed UUID) in the path; query strings like ?source=copy_link are ignored.
const NOTION_LINK = /^(https?:\/\/)?([a-z0-9-]+\.)*(notion\.so|notion\.site|notion\.com)\/\S*?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i;
const BARE_ID = /^([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const NOTION_PAGE_HREF = /^https?:\/\/([a-z0-9-]+\.)*(notion\.so|notion\.site|notion\.com)\/\S*?[0-9a-f]{32}/i;

export const isNotionLink = (text) => { const t = String(text || "").trim(); return NOTION_LINK.test(t) || BARE_ID.test(t); };
export const pageKey = (id) => String(id || "").replace(/-/g, "").toLowerCase();

/* ------------------------------------------------------------------ browser stores */

function storage() { try { return window.localStorage; } catch { return null; } }

function readList(key) {
  const store = storage();
  if (!store) return [];
  try {
    const list = JSON.parse(store.getItem(key) || "[]");
    return Array.isArray(list) ? list.filter((item) => item && typeof item.id === "string") : [];
  } catch { return []; }
}

function writeList(key, list) {
  const store = storage();
  if (!store) return;
  try { store.setItem(key, JSON.stringify(list)); } catch { /* storage full or blocked: pins are a convenience */ }
}

/** What is remembered about a page: enough to draw its row. Never page content. */
export function pageSummary(page) {
  return {
    id: String(page.id),
    title: String(page.title || "Untitled"),
    icon: page.icon && typeof page.icon === "object" ? { type: page.icon.type, value: String(page.icon.value || "") } : null,
    path: Array.isArray(page.path) ? page.path.map(String) : breadcrumb(page),
    isDatabaseRow: Boolean(page.isDatabaseRow),
    lastEditedTime: page.lastEditedTime || null,
    url: page.url || "",
  };
}

export const loadPinned = () => readList(PINNED_KEY);
export const loadOpened = () => readList(OPENED_KEY);

export function togglePinned(page) {
  const list = loadPinned();
  const key = pageKey(page.id);
  const next = list.some((p) => pageKey(p.id) === key)
    ? list.filter((p) => pageKey(p.id) !== key)
    : [{ ...pageSummary(page), pinnedAt: new Date().toISOString() }, ...list].slice(0, MAX_PINNED);
  writeList(PINNED_KEY, next);
  return next;
}

export function rememberOpened(page, now = new Date().toISOString()) {
  const key = pageKey(page.id);
  const next = [{ ...pageSummary(page), openedAt: now }, ...loadOpened().filter((p) => pageKey(p.id) !== key)].slice(0, MAX_OPENED);
  writeList(OPENED_KEY, next);
  return next;
}

/* ------------------------------------------------------------------ rows */

/** Breadcrumb for a page from the picker API: its parent page, or where it lives. */
export function breadcrumb(page) {
  const parent = page?.parent;
  if (!parent) return [];
  if (parent.type === "workspace") return ["Workspace"];
  if (parent.title && parent.type === "page_id") return [parent.title];
  if (parent.type === "database_id" || parent.type === "data_source_id") return ["Database"];
  return [];
}

/**
 * Sections to show for a filter. `server` = { recentDestinations, recentlyEdited } from /pages/recent,
 * `all` = every accessible page (search without a query), `results` = search results when a query is typed.
 */
export function buildSections({ filter, query, pinned, opened, server, all, results }) {
  const pinnedKeys = new Set(pinned.map((p) => pageKey(p.id)));
  const typeOk = (page) => (filter === "pages" ? !page.isDatabaseRow : filter === "databases" ? page.isDatabaseRow : true);
  const rows = (list, meta) => dedupe(list).filter(typeOk).map((page) => ({ page: { ...pageSummary(page), ...pick(page, meta) }, pinned: pinnedKeys.has(pageKey(page.id)) }));

  if (query.trim()) {
    const q = query.trim().toLowerCase();
    if (filter === "favorites") return section("results", "Pinned", "star", rows(rankByTitle(pinned.filter((p) => titleScore(p.title, q) > 0), q), "pinnedAt"));
    return section("results", "Results", "search", rows(rankByTitle(results || [], q), "lastEditedTime"));
  }
  if (filter === "favorites") return section("pinned", "Pinned & Favorites", "star", rows(pinned, "pinnedAt"));
  if (filter === "recent") {
    const out = [];
    out.push(...section("pinned", "Pinned & Favorites", "star", rows(pinned, "pinnedAt")));
    const openedKeys = new Set(opened.map((p) => pageKey(p.id)));
    out.push(...section("opened", "Recently opened", "clock", rows(opened.filter((p) => !pinnedKeys.has(pageKey(p.id))), "openedAt")));
    const edited = [...(server?.recentDestinations || []), ...(server?.recentlyEdited || [])]
      .filter((p) => !pinnedKeys.has(pageKey(p.id)) && !openedKeys.has(pageKey(p.id)));
    out.push(...section("edited", "Recently edited in Notion", "edit", rows(edited, "lastEditedTime")));
    return out;
  }
  const label = filter === "pages" ? "Pages" : filter === "databases" ? "Database pages" : "Shared with Sketchizi";
  return section(filter, label, filter === "databases" ? "database" : filter === "shared" ? "share" : "page", rows(all || [], "lastEditedTime"));
}

/* ------------------------------------------------------------------ title ranking */

/** Lower case, punctuation as spaces, single spaces: "QNA: Why Java8?" -> "qna why java8". */
export function normalizeTitle(text) {
  return String(text || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * How well a title matches the search text (higher is better): exact 5, starts with 4, contains the whole text 3,
 * contains every word 2, some words between 1 and 2 (more words found is higher), none 0.
 */
export function titleScore(title, query) {
  const t = normalizeTitle(title);
  const q = normalizeTitle(query);
  if (!q) return 0;
  if (t === q) return 5;
  if (t.startsWith(q)) return 4;
  if (` ${t} `.includes(` ${q}`) || t.includes(q)) return 3;
  const words = q.split(" ");
  const have = words.filter((w) => t.includes(w)).length;
  if (have === words.length) return 2;
  return have > 0 ? 1 + (have - 1) / words.length : 0; // more of the words found ranks higher
}

/** Best title matches first; pages that match equally keep the order Notion returned them in. */
export function rankByTitle(pages, query) {
  return (Array.isArray(pages) ? pages : [])
    .map((page, index) => ({ page, index, score: titleScore(page?.title, query) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((entry) => entry.page);
}

function section(id, title, icon, items) {
  return items.length ? [{ id, title, icon, rows: items }] : [];
}

function pick(page, meta) {
  if (meta === "openedAt") return { when: page.openedAt, whenLabel: "Opened" };
  if (meta === "pinnedAt") return { when: page.lastEditedTime || null, whenLabel: page.lastEditedTime ? "Modified" : "" };
  return { when: page.lastEditedTime || null, whenLabel: page.lastEditedTime ? "Modified" : "" };
}

function dedupe(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((page) => {
    const key = pageKey(page?.id);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** "2h ago", "1d ago", "Oct 12". */
export function shortAgo(iso, now = Date.now()) {
  const at = Date.parse(iso || "");
  if (!Number.isFinite(at)) return "";
  const minutes = Math.max(0, Math.round((now - at) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  const date = new Date(at);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

export function whenText(row, now = Date.now()) {
  if (!row.when || !row.whenLabel) return "";
  const ago = shortAgo(row.when, now);
  return ago ? `${row.whenLabel} ${ago}` : "";
}

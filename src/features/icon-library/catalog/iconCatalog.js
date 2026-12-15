// The normalized catalog view of library entries. Entries are NOT copied or rewritten: insertion, favourites and
// documents keep using the collections' own objects (same id, same src, same artwork). This module only derives the
// common fields the library needs — a stable key, the source, attribution — and builds the All Icons list.
// Pure (no DOM, no React).

import { allIconsSourceIds, getIconSource, sourceIdOf } from "./iconSources.js";

/** Stable identity of a library entry. Same format the favourites/recents store has always used. */
export const catalogKey = (icon) => `${icon?.source || "local"}:${icon?.id}`;

/** The normalized description of an entry; the original object is kept as `raw`. */
export function describeIcon(icon) {
  const sourceId = sourceIdOf(icon);
  const source = sourceId ? getIconSource(sourceId) : null;
  return {
    key: catalogKey(icon),
    id: icon?.id,
    name: icon?.name || "",
    originalName: icon?.iconName || icon?.originalName || icon?.name || "",
    sourceId,
    sourceLabel: source?.label || "Other",
    category: icon?.sketchCategory || icon?.sdCategory || icon?.category || "",
    keywords: [...(Array.isArray(icon?.searchAliases) ? icon.searchAliases : []), ...(Array.isArray(icon?.tags) ? icon.tags : [])],
    src: icon?.src || "",
    attribution: source?.attribution || "",
    license: source?.license || "",
    homepage: source?.homepage || "",
    raw: icon,
  };
}

/**
 * All Icons: the general collections, plus the specialized ones the user included, interleaved so one collection
 * never buries the others when browsing. Exact duplicates (same key, or same artwork URL) appear once.
 * @param {Record<string, object[]>} bySource lists keyed by source id
 * @param {{ include?: string[] }} [options] specialized source ids to include (e.g. ["aws"])
 */
export function buildAllIcons(bySource, { include = [] } = {}) {
  const lists = allIconsSourceIds(include).map((id) => bySource?.[id]).filter(Array.isArray);
  const seenKeys = new Set();
  const seenSrc = new Set();
  const out = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i += 1) {
    for (const items of lists) {
      const icon = items[i];
      if (!icon?.src) continue;
      const key = catalogKey(icon);
      // Data-URI artwork is generated per entry, so only real asset URLs can identify a duplicate file.
      const srcKey = icon.src.startsWith("data:") ? "" : icon.src;
      if (seenKeys.has(key) || (srcKey && seenSrc.has(srcKey))) continue;
      seenKeys.add(key);
      if (srcKey) seenSrc.add(srcKey);
      out.push(icon);
    }
  }
  return out;
}

/** Lookup by stable key across every collection, to refresh stored favourites/recents with current artwork URLs. */
export function indexByKey(lists) {
  const map = new Map();
  for (const items of lists || []) for (const icon of items || []) if (icon) map.set(catalogKey(icon), icon);
  return map;
}

/** A stored favourite/recent entry re-resolved against the live catalog; the stored copy is the fallback. */
export function refreshStoredIcon(stored, byKey) {
  return byKey.get(catalogKey(stored)) || stored;
}

/** Counts per source, for collection labels. */
export function countBySource(bySource) {
  return Object.fromEntries(Object.entries(bySource || {}).map(([id, items]) => [id, Array.isArray(items) ? items.length : 0]));
}

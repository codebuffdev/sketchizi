// The normalized catalog view of library entries. Entries are NOT copied or rewritten: insertion, favourites and
// documents keep using the collections' own objects (same id, same src, same artwork). This module only derives the
// common fields the library needs: a stable key, the source, attribution.
// Pure (no DOM, no React).

import { getIconSource, sourceIdOf } from "./iconSources.js";

/**
 * Stable identity of a library entry. Same format the favourites/recents store has always used.
 * The Google Cloud icons came from Eraser before: entries stored then are the same icons as today's.
 */
export const catalogKey = (icon) => {
  const source = icon?.source === "eraser" && String(icon.id).startsWith("gcp-") ? "gcp" : icon?.source;
  return `${source || "local"}:${icon?.id}`;
};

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

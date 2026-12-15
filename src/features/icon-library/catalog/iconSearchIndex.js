// Local search index for the icon library. Text is normalized once per icon list (cached by array identity), so a
// keystroke only compares prepared strings instead of re-normalizing thousands of names. No external service.
//
// Ranking (higher first), matching the library's established order:
//   exact name > exact id > exact alias > name prefix > whole word > word prefix > name contains
//   > alias prefix/contains > keyword/tag > synonym matches > category/source > all words somewhere.
// Pure (no DOM, no React).

import { synonymsFor } from "./iconSynonyms.js";

export function normalizeSearchValue(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const list = (value) => (Array.isArray(value) ? value : []);

function prepare(icon, index) {
  const name = normalizeSearchValue(icon?.name);
  const aliases = [...list(icon?.searchAliases), ...list(icon?.keywords)].map(normalizeSearchValue).filter(Boolean);
  const tags = list(icon?.tags).map(normalizeSearchValue).filter(Boolean);
  const metadata = normalizeSearchValue([icon?.subtitle, icon?.category, icon?.source, icon?.catalog, icon?.sketchCategory].filter(Boolean).join(" "));
  const id = normalizeSearchValue(icon?.id);
  return {
    icon,
    index,
    name,
    words: name ? name.split(" ") : [],
    id,
    aliases,
    tags,
    metadata,
    haystack: [name, id, metadata, ...aliases, ...tags].join(" "),
  };
}

const CACHE = new WeakMap();

/** Prepared entries for an icon list; rebuilt only when the list itself changes. */
export function buildSearchIndex(icons) {
  const source = Array.isArray(icons) ? icons : [];
  let prepared = CACHE.get(source);
  if (!prepared) {
    prepared = source.map(prepare);
    CACHE.set(source, prepared);
  }
  return prepared;
}

/** Direct match score of one prepared entry for a normalized query (0 = no match). */
export function scorePrepared(entry, q) {
  if (!q) return 0;
  const { name, words, id, aliases, tags, metadata } = entry;
  if (name === q) return 1000;
  if (id === q) return 950;
  if (aliases.includes(q)) return 900;
  if (name.startsWith(q)) return 850;
  if (words.includes(q)) return 825;
  if (words.some((word) => word.startsWith(q))) return 800;
  if (name.includes(q)) return 750;
  if (aliases.some((alias) => alias.startsWith(q))) return 700;
  if (aliases.some((alias) => alias.includes(q))) return 650;
  if (tags.includes(q)) return 600;
  if (tags.some((tag) => tag.includes(q))) return 500;
  if (metadata.includes(q)) return 250;
  const queryWords = q.split(" ").filter(Boolean);
  return queryWords.length && queryWords.every((word) => entry.haystack.includes(word)) ? 100 : 0;
}

/** Synonym hits rank under direct name/alias/keyword hits but above category matches. */
function synonymScore(entry, synonyms) {
  let best = 0;
  for (const synonym of synonyms) {
    const direct = scorePrepared(entry, synonym);
    // Only name / alias / tag hits count for a synonym; a category hit on a synonym is too loose.
    if (direct >= 500) best = Math.max(best, direct >= 750 ? 400 : 350);
    if (best === 400) break;
  }
  return best;
}

/**
 * Ranked matches for a query. Ties keep the list's original order (collection order).
 * @param {object[]} icons
 * @param {string} query
 * @param {{ limit?: number }} [options]
 */
export function searchIcons(icons, query, { limit = Infinity } = {}) {
  const source = Array.isArray(icons) ? icons : [];
  const q = normalizeSearchValue(query);
  if (!q) return source;
  const prepared = buildSearchIndex(source);
  const synonyms = synonymsFor(q);
  const hits = [];
  for (const entry of prepared) {
    let score = scorePrepared(entry, q);
    if (score < 400 && synonyms.length) score = Math.max(score, synonymScore(entry, synonyms));
    if (score > 0) hits.push({ entry, score });
  }
  hits.sort((a, b) => b.score - a.score || a.entry.index - b.entry.index);
  const out = [];
  for (const hit of hits) {
    out.push(hit.entry.icon);
    if (out.length >= limit) break;
  }
  return out;
}

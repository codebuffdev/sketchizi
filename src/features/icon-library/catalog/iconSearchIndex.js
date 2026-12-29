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
    // "C++" and "C#" are not "C".
    .replace(/\+\+/g, "plusplus").replace(/([a-z])#/g, "$1sharp")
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
    haystack: ` ${[name, id, metadata, ...aliases, ...tags].join(" ")}`,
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
  // A short query inside a longer word is noise: "s3" is not in "CSS3", "ai" is not in "Mail".
  const inside = q.length > 3;
  if (name === q) return 1000;
  if (id === q) return 950;
  if (aliases.includes(q)) return 900;
  if (name.startsWith(q)) return 850;
  if (words.includes(q)) return 825;
  if (words.some((word) => word.startsWith(q))) return 800;
  if (inside ? name.includes(q) : ` ${name}`.includes(` ${q}`)) return 750;
  if (aliases.some((alias) => alias.startsWith(q))) return 700;
  if (aliases.some((alias) => (inside ? alias.includes(q) : ` ${alias}`.includes(` ${q}`)))) return 650;
  if (tags.includes(q)) return 600;
  if (tags.some((tag) => (inside ? tag.includes(q) : ` ${tag}`.includes(` ${q}`)))) return 500;
  if (` ${metadata}`.includes(` ${q}`)) return 250;
  const queryWords = q.split(" ").filter(Boolean);
  return queryWords.length && queryWords.every((word) => entry.haystack.includes(` ${word}`)) ? 100 : 0;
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
 * Ranked matches with their score, best first. Ties keep the list's original order (collection order).
 * `similar` marks icons that only match a synonym ("Disk" for "s3"), not the words that were typed.
 * @returns {{ icon: object, score: number, similar: boolean }[]}
 */
export function rankIcons(icons, query) {
  const q = normalizeSearchValue(query);
  if (!q) return [];
  const synonyms = synonymsFor(q);
  const hits = [];
  for (const entry of buildSearchIndex(icons)) {
    const direct = scorePrepared(entry, q);
    const loose = direct < 400 && synonyms.length ? synonymScore(entry, synonyms) : 0;
    const score = Math.max(direct, loose);
    if (score > 0) hits.push({ icon: entry.icon, index: entry.index, score, similar: loose > direct });
  }
  return hits.sort((a, b) => b.score - a.score || a.index - b.index);
}

/** The matching icons of a list, best first; the whole list when nothing is typed. */
export function searchIcons(icons, query, { limit = Infinity } = {}) {
  const source = Array.isArray(icons) ? icons : [];
  if (!normalizeSearchValue(query)) return source;
  return rankIcons(source, query).slice(0, limit).map((hit) => hit.icon);
}

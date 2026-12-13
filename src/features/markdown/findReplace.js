// Pure helpers for Find & Replace. The DOM side (ranges, highlights) lives in MarkdownTab.jsx.

/** Start offsets of every non-overlapping match of `query` in `text`. */
export function findIndices(text, query, { caseSensitive = false } = {}) {
  const hay = String(text ?? "");
  const needle = String(query ?? "");
  if (!needle) return [];
  const h = caseSensitive ? hay : hay.toLowerCase();
  const n = caseSensitive ? needle : needle.toLowerCase();
  const out = [];
  for (let at = h.indexOf(n); at !== -1; at = h.indexOf(n, at + n.length)) out.push(at);
  return out;
}

/** Replaces every match in a plain string (used for code blocks, which are plain text). */
export function replaceAllIn(text, query, replacement, options) {
  const hits = findIndices(text, query, options);
  let out = String(text ?? "");
  for (let k = hits.length - 1; k >= 0; k -= 1) out = out.slice(0, hits[k]) + replacement + out.slice(hits[k] + String(query).length);
  return out;
}

/** Wraps a 0-based index into 0..count-1 (count 0 -> -1). */
export const wrapIndex = (index, count) => (count ? ((index % count) + count) % count : -1);

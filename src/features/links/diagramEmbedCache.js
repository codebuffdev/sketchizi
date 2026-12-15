// "Last known picture" of every diagram that a document embeds.
//
// A `sketchizi-diagram` embed is a live reference (`sketchizi://tab/<id>`). While the source canvas exists the embed
// redraws from it. The moment that canvas is closed for good there is nothing left to draw from, so each successful
// live render also stores its SVG here. The embed then still shows the picture, with a banner, instead of an error.
//
// Pure (storage is injected) so it runs in Node tests. Entries are small, capped in number and size, and best effort:
// a full or blocked storage never breaks rendering.

export const CACHE_KEY = "sketchizi-diagram-embed-cache-v1";
export const MAX_ENTRIES = 40;
export const MAX_SVG_CHARS = 600_000;

const keyOf = (address) => {
  const m = String(address || "").trim().match(/^sketchizi:\/\/tab\/([A-Za-z0-9_-]+)(?:#(.*))?$/);
  return m ? `${m[1]}${m[2] ? `#${m[2]}` : ""}` : "";
};

function readAll(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(CACHE_KEY) || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

/** Remembers the picture. Returns true when stored. Oversized pictures are skipped, never truncated. */
export function saveEmbedSnapshot(storage, address, { svg, name = "" }, now = Date.now()) {
  const key = keyOf(address);
  if (!key || typeof svg !== "string" || !svg.startsWith("<svg") || svg.length > MAX_SVG_CHARS) return false;
  const all = readAll(storage);
  all[key] = { svg, name: String(name || ""), at: now };
  const keys = Object.keys(all).sort((a, b) => (all[b].at || 0) - (all[a].at || 0));
  for (const stale of keys.slice(MAX_ENTRIES)) delete all[stale];
  try { storage.setItem(CACHE_KEY, JSON.stringify(all)); return true; } catch { return false; }
}

/** `{ svg, name, at }` or null. */
export function loadEmbedSnapshot(storage, address) {
  const key = keyOf(address);
  const entry = key ? readAll(storage)[key] : null;
  return entry && typeof entry.svg === "string" ? entry : null;
}

export function forgetEmbedSnapshot(storage, address) {
  const key = keyOf(address);
  if (!key) return;
  const all = readAll(storage);
  if (!(key in all)) return;
  delete all[key];
  try { storage.setItem(CACHE_KEY, JSON.stringify(all)); } catch { /* best effort */ }
}

/** Drops script elements and on* handlers from a cached SVG string before it is put back into the page. */
export function sanitizeSvgMarkup(svg) {
  return String(svg)
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, "");
}

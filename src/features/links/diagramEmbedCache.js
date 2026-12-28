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

const ACTIVE_ELEMENTS = new Set(["script", "iframe", "object", "embed", "base", "meta", "link", "form"]);
const ACTIVE_ADDRESS = /^(javascript|vbscript|data:(?!image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]|font\/|application\/(font|x-font|octet-stream)))/i;
/** An address as the browser reads it: control characters and white space do not count. */
// eslint-disable-next-line no-control-regex
const isActiveAddress = (value) => ACTIVE_ADDRESS.test(String(value).replace(/[\u0000-\u0020\u007f-\u00a0]+/g, ""));

function removeActiveParts(root) {
  for (const el of [root, ...root.querySelectorAll("*")]) {
    const name = el.localName.toLowerCase();
    const animatesAddress = /^(set|animate)/.test(name) && /href$/i.test(el.getAttribute("attributeName") || "");
    if (ACTIVE_ELEMENTS.has(name) || animatesAddress) { el.remove(); continue; }
    for (const { name: attribute, localName, value } of [...el.attributes]) {
      if (/^on/i.test(localName) || /^srcdoc$/i.test(localName) || (/^(href|src|action|formaction)$/i.test(localName) && isActiveAddress(value))) el.removeAttribute(attribute);
    }
  }
}

/**
 * A stored picture without anything that could run. It is kept inside the document, so it can come from somebody else's
 * file: the browser itself reads it and its parts are checked one by one, because text patterns can be written around.
 */
export function sanitizeSvgMarkup(svg) {
  const text = String(svg);
  if (typeof DOMParser === "undefined") { // Node (tests): there is no page to protect
    return text
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/(href|xlink:href)\s*=\s*("|')\s*javascript:[^"']*\2/gi, "");
  }
  let root = new DOMParser().parseFromString(text, "image/svg+xml");
  root = root.querySelector("parsererror") ? new DOMParser().parseFromString(text, "text/html").querySelector("svg") : root.documentElement;
  if (root?.localName !== "svg") return "";
  removeActiveParts(root);
  return new XMLSerializer().serializeToString(root);
}

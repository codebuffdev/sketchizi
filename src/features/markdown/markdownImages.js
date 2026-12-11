// Pure helpers for images in the Markdown tab (no DOM, so they run in Node tests).
//
// An image that sits alone on a line is an image BLOCK. It is stored as ordinary Markdown, `![caption](src)`, with an
// optional display width kept in the title: `![caption](src "md-width=60%")`. Other Markdown viewers show that as a
// tooltip and ignore it, so files stay portable. Images you upload become data: URLs; the Source view swaps those
// (often hundreds of KB) for short `sketchizi-image:N` tokens so the text stays readable and fast.

export const MIN_IMAGE_WIDTH = 10;
export const IMAGE_WIDTH_PRESETS = Object.freeze([25, 50, 75, 100]);

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"([^"]*)")?\s*\)$/;
const WIDTH_TITLE_RE = /^md-width=(\d{1,3})%$/;

const clampWidth = (n) => Math.max(MIN_IMAGE_WIDTH, Math.min(100, Math.round(n)));

/** Display width (percent of the page) stored in an image title, or null for "natural size, up to full width". */
export function imageWidthFromTitle(title) {
  const m = String(title ?? "").match(WIDTH_TITLE_RE);
  if (!m) return null;
  const n = clampWidth(Number(m[1]));
  return n >= 100 ? null : n;
}
export const imageTitleFromWidth = (width) => (Number.isFinite(width) && width > 0 && width < 100 ? `md-width=${clampWidth(width)}%` : "");

/** `![alt](src "title")` alone on a line -> { alt, src, width }; anything else -> null. */
export function parseImageLine(text) {
  const line = String(text ?? "").trim();
  if (!line || line.includes("\n")) return null;
  const m = line.match(IMAGE_LINE_RE);
  if (!m) return null;
  const src = m[2].replace(/^<|>$/g, "");
  if (!src) return null;
  return { alt: m[1], src, width: imageWidthFromTitle(m[3]) };
}

/** Serialises an image block. Brackets and line breaks are dropped from the caption; awkward URLs get <angle brackets>. */
export function imageToMarkdown({ alt = "", src = "", width = null } = {}) {
  const caption = String(alt).replace(/[\[\]\n\r]+/g, " ").replace(/\s+/g, " ").trim();
  const target = /[\s()]/.test(src) ? `<${src}>` : src;
  const title = imageTitleFromWidth(width);
  return `![${caption}](${target}${title ? ` "${title}"` : ""})`;
}

/* ------------------------------------------------------------------ data: URL tokens for the Source view */

const DATA_IMAGE_RE = /(\]\()(data:image\/[a-z0-9.+-]+;[^)\s>]+)/gi;
const TOKEN_RE = /sketchizi-image:(\d+)/g;

/** Replaces each embedded data: image with a short token. `store` (a Map) remembers token -> original URL. */
export function collapseDataImages(text, store) {
  return String(text ?? "").replace(DATA_IMAGE_RE, (_, head, url) => {
    for (const [id, known] of store) if (known === url) return `${head}sketchizi-image:${id}`;
    const id = String(store.size + 1);
    store.set(id, url);
    return `${head}sketchizi-image:${id}`;
  });
}
/** Puts the original data: URLs back. Tokens the store does not know stay as typed. */
export const expandDataImages = (text, store) => String(text ?? "").replace(TOKEN_RE, (match, id) => store.get(id) ?? match);

/* ------------------------------------------------------------------ sizing */

/** Scales (width, height) down so the longer edge is at most `max`. Never scales up. */
export function fitWithin(width, height, max) {
  const longest = Math.max(width, height);
  if (!(longest > 0) || longest <= max) return { width: Math.round(width), height: Math.round(height) };
  const scale = max / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Approximate decoded size of a data: URL, in bytes. */
export function dataUrlBytes(dataUrl) {
  const comma = String(dataUrl).indexOf(",");
  if (comma < 0) return 0;
  const body = dataUrl.length - comma - 1;
  const padding = dataUrl.endsWith("==") ? 2 : dataUrl.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((body * 3) / 4) - padding);
}

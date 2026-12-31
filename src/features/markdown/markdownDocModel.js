// Markdown tab: pure model + parser. No React, no DOM, so it runs in Node tests.
//
// A markdown document rides on the workspace tab (`tab.markdownDoc`), the same way Thinking Boards and
// Todo items do. The parser below is deliberately separate from the canvas Markdown Box parser: it keeps the
// SOURCE LINE of every block and list item (needed for clickable task boxes, outline jumps and scroll sync),
// and it understands images, nested block quotes, footnote-free GFM, autolinks and hard line breaks.

export const MARKDOWN_SCHEMA_VERSION = 1;
// "edit" = the Notion-style page you type into; "source" = the raw Markdown text (toggled by a button).
export const MARKDOWN_VIEW_MODES = Object.freeze(["edit", "source"]);

export const STARTER_MARKDOWN = `# Welcome to your notebook

Click anywhere and write. Type **/** on an empty line to add a list, a table, a picture or a drawing.

## Try it

- [x] Tick off a to-do
- [ ] Type **/draw** to draw on the page
- [ ] Select some words to make them **bold**, *italic* or coloured

> Tip: press **Ctrl/Cmd + B** for bold, **Ctrl/Cmd + I** for italic, **Ctrl/Cmd + K** for a link.

| Type this | You get |
| --- | :---: |
| # and a space | A heading |
| - and a space | A list |
| [] and a space | A to-do |

\`\`\`js
const greet = (name) => \`Hello, \${name}!\`;
\`\`\`
`;

/** The sample page from before the tab was called Notebook: tabs still holding it unchanged count as empty. */
const OLD_STARTER = `# Welcome to Markdown

Write on the left, read on the right. Everything here is **plain Markdown** you own.

## What works

- [x] Headings, **bold**, *italic*, <u>underline</u>, ~~strike~~ and \`inline code\`
- [x] Task lists you can click in the preview
- [ ] Tables, quotes, code blocks and images

> Tip: press **Ctrl/Cmd + B** for bold, **Ctrl/Cmd + I** for italic, **Ctrl/Cmd + K** for a link.

| Mode | Shortcut |
| --- | :---: |
| Source | Ctrl/Cmd + 1 |
| Split | Ctrl/Cmd + 2 |
| Preview | Ctrl/Cmd + 3 |

\`\`\`js
const greet = (name) => \`Hello, \${name}!\`;
\`\`\`
`;

const STARTERS = new Set([STARTER_MARKDOWN.trim(), OLD_STARTER.trim()]);
export const isStarterText = (text) => STARTERS.has(String(text ?? "").trim());

export function createMarkdownDoc({ title = "Notebook", text = STARTER_MARKDOWN } = {}) {
  const now = new Date().toISOString();
  return { schema: MARKDOWN_SCHEMA_VERSION, title, text, viewMode: "edit", createdAt: now, updatedAt: now };
}

export function normalizeMarkdownDoc(doc, fallbackTitle = "Notebook") {
  const base = doc && typeof doc === "object" && !Array.isArray(doc) ? doc : {};
  const now = new Date().toISOString();
  return {
    schema: MARKDOWN_SCHEMA_VERSION,
    title: typeof base.title === "string" && base.title.trim() ? base.title : fallbackTitle,
    text: typeof base.text === "string" ? base.text : "",
    // Older documents saved "split"/"preview"; both open in the page editor now.
    viewMode: base.viewMode === "source" ? "source" : "edit",
    createdAt: typeof base.createdAt === "string" ? base.createdAt : now,
    updatedAt: typeof base.updatedAt === "string" ? base.updatedAt : now,
  };
}

export const withMarkdownText = (doc, text) => ({ ...doc, text, updatedAt: new Date().toISOString() });
export const withMarkdownViewMode = (doc, viewMode) => (MARKDOWN_VIEW_MODES.includes(viewMode) ? { ...doc, viewMode } : doc);

/* ------------------------------------------------------------------ safety */

/** Only these schemes may become a live link or image; everything else (javascript:, data: html, ...) is dropped. */
export function sanitizeUrl(url, { image = false } = {}) {
  // Browsers skip these characters too, so "java<tab>script:" has to be read here the way they read it.
  // eslint-disable-next-line no-control-regex
  const value = String(url ?? "").replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").trim();
  if (!value) return "";
  if (value.startsWith("#") || value.startsWith("/") || value.startsWith("./") || value.startsWith("../")) return value;
  const scheme = value.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (!scheme) return value; // relative path
  if (image) return scheme === "http" || scheme === "https" || (scheme === "data" && /^data:image\/(png|jpe?g|gif|webp|avif);/i.test(value)) ? value : "";
  return scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel" || scheme === "sketchizi" ? value : "";
}


/* ------------------------------------------------------------------ colours (Notion-style) */

/**
 * Text / background colours. A coloured run is stored as `<span data-tc="red" data-bg="yellow">text</span>` so the
 * Markdown stays portable and the editor can pick a shade that suits the light or dark page (see markdown-tab.css).
 * `text` / `bg` hold [light, dark] values; the HTML export uses the light ones.
 */
export const MARKDOWN_COLORS = Object.freeze([
  { id: "gray", label: "Gray", text: ["#787774", "#9b9b9b"], bg: ["#f1f1ef", "#454b4e"] },
  { id: "brown", label: "Brown", text: ["#9f6b53", "#ba856f"], bg: ["#f4eeee", "#434040"] },
  { id: "orange", label: "Orange", text: ["#d9730d", "#c77d48"], bg: ["#fbecdd", "#594a3a"] },
  { id: "yellow", label: "Yellow", text: ["#cb912f", "#ca9849"], bg: ["#fbf3db", "#59563b"] },
  { id: "green", label: "Green", text: ["#448361", "#529e72"], bg: ["#edf3ec", "#354c4b"] },
  { id: "blue", label: "Blue", text: ["#337ea9", "#5e87c9"], bg: ["#e7f3f8", "#364954"] },
  { id: "purple", label: "Purple", text: ["#9065b0", "#9d68d3"], bg: ["#f6f3f9", "#443f57"] },
  { id: "pink", label: "Pink", text: ["#c14c8a", "#d15796"], bg: ["#faf1f5", "#533b4c"] },
  { id: "red", label: "Red", text: ["#d44c47", "#df5452"], bg: ["#fdebec", "#594141"] },
]);
const COLOR_IDS = new Set(MARKDOWN_COLORS.map((c) => c.id));
/** "default" is a real value: it overrides a colour inherited from an outer run. */
/** A custom colour is stored as a plain `#rrggbb` value in the same attribute: `<span data-tc="#ff8800">`. */
const CUSTOM_COLOR_RE = /^#[0-9a-f]{6}$/i;
export const isCustomColor = (id) => typeof id === "string" && CUSTOM_COLOR_RE.test(id);
export const isColorId = (id) => id === "default" || COLOR_IDS.has(id) || isCustomColor(id);
export const colorById = (id) => MARKDOWN_COLORS.find((c) => c.id === id) || null;
/** The CSS value for a colour id: `part` is "text" or "bg"; named colours have a [light, dark] pair, custom ones a single value. */
export const colorValue = (id, part = "text", dark = false) => (isCustomColor(id) ? id.toLowerCase() : colorById(id)?.[part]?.[dark ? 1 : 0] || null);

/* ------------------------------------------------------------------ fonts */

/**
 * Inline fonts share the coloured-run span: `<span data-ff="kalam">text</span>`. The ids match the text dock's font list
 * (Kalam, Comic Shanns, JetBrains Mono, Zed Mono) so a page can use the same faces as the canvas.
 */
/** What a page is written in until the writer picks something else (`--mdt-page` in markdown-tab.css). */
export const PAGE_FONT = Object.freeze({ id: "default", label: "IBM Plex Mono", css: '"IBM Plex Mono", ui-monospace, monospace' });
export const MARKDOWN_FONTS = Object.freeze([
  { id: "kalam", label: "Kalam", css: '"Kalam", cursive' },
  { id: "comic-shanns", label: "Comic Shanns", css: '"Comic Shanns", "Comic Sans MS", cursive' },
  { id: "mono", label: "JetBrains Mono", css: '"JetBrains Mono", ui-monospace, monospace' },
  { id: "zed-mono", label: "Zed Mono", css: '"Zed Mono", ui-monospace, monospace' },
  { id: "inter", label: "Inter", css: '"Inter Variable", Inter, sans-serif' },
]);
/** No longer offered, but pages written in them stay readable and keep their look. */
const RETIRED_FONTS = [
  { id: "plex-mono", css: PAGE_FONT.css }, // the page font itself
  { id: "excalifont", css: '"Excalifont", "Virgil", cursive' },
  { id: "handwritten", css: '"Virgil", "Excalifont", cursive' },
];
const ALL_FONTS = [...MARKDOWN_FONTS, ...RETIRED_FONTS];
const FONT_IDS = new Set(ALL_FONTS.map((f) => f.id));
export const isFontId = (id) => id === "default" || FONT_IDS.has(id);
export const fontById = (id) => ALL_FONTS.find((f) => f.id === id) || null;
export const fontCss = (id) => fontById(id)?.css || null;

const COLOR_VALUE = "(?:[a-z]+|#[0-9a-fA-F]{6})";
const FONT_VALUE = "[a-z]+(?:-[a-z]+)*";
const RUN_ATTR = `\\s+(?:data-(?:tc|bg)="${COLOR_VALUE}"|data-ff="${FONT_VALUE}")`;
const COLOR_OPEN_RE = new RegExp(`^<span((?:${RUN_ATTR})+)\\s*>`);
const COLOR_TAG_RE = new RegExp(`<\\/?span(?:${RUN_ATTR})*\\s*>`, "g");
export const stripColorTags = (text) => String(text ?? "").replace(COLOR_TAG_RE, "");

/** Reads `data-tc="x" data-bg="y" data-ff="z"` into { tc, bg, ff } (unknown names dropped); null when none survives. */
function parseColorAttrs(attrs) {
  const lower = (v) => (v && v.startsWith("#") ? v.toLowerCase() : v);
  const tc = lower(attrs.match(/data-tc="([a-z]+|#[0-9a-fA-F]{6})"/)?.[1]);
  const bg = lower(attrs.match(/data-bg="([a-z]+|#[0-9a-fA-F]{6})"/)?.[1]);
  const ff = attrs.match(/data-ff="([a-z]+(?:-[a-z]+)*)"/)?.[1];
  const out = {};
  if (tc && isColorId(tc)) out.tc = tc;
  if (bg && isColorId(bg)) out.bg = bg;
  if (ff && isFontId(ff)) out.ff = ff;
  return out.tc || out.bg || out.ff ? out : null;
}

/** Removes only the font attribute from every run, dropping runs that carried nothing else (colours survive a font reset). */
export function stripFontTags(text) {
  const src = String(text ?? "");
  const re = new RegExp(`<span((?:${RUN_ATTR})+)\\s*>|<\\/span>`, "g");
  const stack = [];
  let out = "";
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    out += src.slice(last, m.index);
    last = m.index + m[0].length;
    if (m[0] === "</span>") { out += stack.pop() === false ? "" : "</span>"; continue; }
    const kept = m[1].replace(/\s+data-ff="[^"]*"/g, "");
    stack.push(Boolean(kept.trim()));
    out += kept.trim() ? `<span${kept}>` : "";
  }
  return out + src.slice(last);
}

/** Index range of the `</span>` that closes the run whose content starts at `from` (nested spans are counted). */
function findSpanClose(text, from) {
  const re = /<span\b|<\/span>/g;
  re.lastIndex = from;
  let depth = 1;
  let m;
  while ((m = re.exec(text))) {
    depth += m[0] === "</span>" ? -1 : 1;
    if (depth === 0) return { start: m.index, end: m.index + m[0].length };
  }
  return null;
}

/**
 * Colours a whole run of inline Markdown. `tc` / `bg`: a colour id, "default" or undefined (leave alone).
 * Picking "default" clears every colour on the run, which is what resetting means in a page editor.
 */
export function colorMarkdown(md, { tc, bg, ff } = {}) {
  let text = String(md ?? "");
  if (!text.trim()) return text;
  if (tc === "default" || bg === "default") return stripColorTags(text);
  if (ff === "default") return stripFontTags(text);
  const attrs = [tc && isColorId(tc) ? ` data-tc="${tc}"` : "", bg && isColorId(bg) ? ` data-bg="${bg}"` : "", ff && isFontId(ff) ? ` data-ff="${ff}"` : ""].join("");
  return attrs ? `<span${attrs}>${text}</span>` : text;
}

/* ------------------------------------------------------------------ inline */

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!|~>]/;

/**
 * Inline Markdown -> a tree of plain nodes: { t: "text"|"code"|"strong"|"em"|"del"|"u"|"link"|"image"|"color"|"br", ... }.
 * Unmatched markers stay literal so half-typed Markdown never disappears.
 */
export function parseInlineNodes(source) {
  const text = String(source ?? "");
  const out = [];
  let buffer = "";
  const flush = () => { if (buffer) { out.push({ t: "text", text: buffer }); buffer = ""; } };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      if (text[i + 1] === "\n") { flush(); out.push({ t: "br" }); i += 2; continue; }
      if (ESCAPABLE.test(text[i + 1])) { buffer += text[i + 1]; i += 2; continue; }
    }
    if (ch === " " && text[i + 1] === " " && text.slice(i).match(/^ {2,}\n/)) {
      flush(); out.push({ t: "br" }); i += text.slice(i).match(/^ {2,}\n/)[0].length; continue;
    }
    const rest = text.slice(i);
    let m;
    if (ch === "`" && (m = rest.match(/^(`+)([\s\S]*?[^`])\1(?!`)/))) {
      flush(); out.push({ t: "code", text: m[2].replace(/^ (.*) $/s, "$1") }); i += m[0].length; continue;
    }
    if (ch === "!" && (m = rest.match(/^!\[([^\]]*)\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"([^"]*)")?\s*\)/))) {
      flush(); out.push({ t: "image", alt: m[1], src: m[2].replace(/^<|>$/g, ""), title: m[3] || "" }); i += m[0].length; continue;
    }
    if (ch === "[" && (m = rest.match(/^\[((?:[^\[\]\\]|\\.)+)\]\(\s*(<[^>]*>|[^)\s]+)(?:\s+"([^"]*)")?\s*\)/))) {
      flush(); out.push({ t: "link", href: m[2].replace(/^<|>$/g, ""), title: m[3] || "", children: parseInlineNodes(m[1]) }); i += m[0].length; continue;
    }
    if (ch === "<" && (m = rest.match(COLOR_OPEN_RE))) {
      const close = findSpanClose(text, i + m[0].length);
      if (close) {
        const inner = parseInlineNodes(text.slice(i + m[0].length, close.start));
        const attrs = parseColorAttrs(m[1]);
        flush();
        if (attrs) out.push({ t: "color", ...attrs, children: inner }); else out.push(...inner);
        i = close.end;
        continue;
      }
    }
    if (ch === "<" && (m = rest.match(/^<u>(?=[^\s<])([\s\S]*?)<\/u>/i))) {
      flush(); out.push({ t: "u", children: parseInlineNodes(m[1]) }); i += m[0].length; continue;
    }
    if (ch === "<" && (m = rest.match(/^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i))) {
      flush(); out.push({ t: "link", href: m[1], title: "", children: [{ t: "text", text: m[1] }] }); i += m[0].length; continue;
    }
    if (ch === "h" && (m = rest.match(/^https?:\/\/[^\s<>)\]]+[^\s<>)\].,;:!?'"]/)) && (i === 0 || /[\s(]/.test(text[i - 1]))) {
      flush(); out.push({ t: "link", href: m[0], title: "", children: [{ t: "text", text: m[0] }] }); i += m[0].length; continue;
    }
    if ((ch === "*" || ch === "_" || ch === "~") && !(ch === "_" && i > 0 && /\w/.test(text[i - 1]))) {
      if ((m = rest.match(/^(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/))) {
        flush(); out.push({ t: "strong", children: [{ t: "em", children: parseInlineNodes(m[2]) }] }); i += m[0].length; continue;
      }
      if ((m = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1(?![*_])/))) {
        flush(); out.push({ t: "strong", children: parseInlineNodes(m[2]) }); i += m[0].length; continue;
      }
      if ((m = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/))) {
        flush(); out.push({ t: "del", children: parseInlineNodes(m[1]) }); i += m[0].length; continue;
      }
      if (ch !== "~" && (m = rest.match(/^(\*|_)(?=[^\s*_])([\s\S]*?[^\s*_])\1(?![*_\w])/))) {
        flush(); out.push({ t: "em", children: parseInlineNodes(m[2]) }); i += m[0].length; continue;
      }
    }
    buffer += ch;
    i += 1;
  }
  flush();
  return out;
}

export function inlineToPlainText(nodes) {
  return (nodes || []).map((node) => {
    if (node.t === "text" || node.t === "code") return node.text;
    if (node.t === "image") return node.alt || "";
    if (node.t === "br") return " ";
    return inlineToPlainText(node.children);
  }).join("");
}

/* ------------------------------------------------------------------ blocks */

const FENCE_RE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)([^`]*)$/;

/**
 * The info string after a code fence: the language, then optional attributes. A file name is kept as title="…"
 * (```java title="Test.java"), the convention most Markdown tools use; ``` title="x" has a name and no language.
 */
export function parseFenceInfo(first = "", rest = "") {
  let lang = String(first || "");
  let tail = String(rest || "");
  if (lang.includes("=")) { tail = `${lang}${tail}`; lang = ""; }
  const m = /(?:^|\s)(?:title|filename|file)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/i.exec(tail);
  const title = m ? (m[1] ?? m[2] ?? m[3] ?? "").trim() : "";
  return { lang: lang.toLowerCase(), title };
}
const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)[ \t]*#*[ \t]*$/;
const HR_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE_RE = /^ {0,3}>[ ]?(.*)$/;
const LIST_RE = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;
const SETEXT_RE = /^ {0,3}(=+|-+)[ \t]*$/;

function splitRow(line) {
  let text = String(line).trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells = [];
  let cur = "";
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\\" && text[i + 1] === "|") { cur += "|"; i += 1; continue; }
    if (text[i] === "`") { // pipes inside code spans do not split cells
      const end = text.indexOf("`", i + 1);
      if (end > -1) { cur += text.slice(i, end + 1); i = end; continue; }
    }
    if (text[i] === "|") { cells.push(cur.trim()); cur = ""; continue; }
    cur += text[i];
  }
  cells.push(cur.trim());
  return cells;
}

const isTableStart = (line, next) => line.includes("|") && next !== undefined && next.includes("-") && TABLE_SEP_RE.test(next) && next.includes("|");
const startsBlock = (line, next) =>
  FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line) || LIST_RE.test(line) || isTableStart(line, next);

export const slugify = (text) => String(text).toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s+/g, "-") || "section";

/**
 * Parses source into blocks. Every block carries `line` (0-based start line in the source) and `endLine`.
 * List items carry their own `line` so a checkbox can be flipped in the source.
 */
/**
 * Spaces in front of a line of text are written as no-break spaces: Markdown ignores ordinary ones, or reads four of them as
 * code. Ordinary ones, from another editor or from the time they were saved like that, count the same when read.
 */
export const keepIndent = (text) => String(text ?? "").replace(/^[ \t]+(?=\S)/gm, (gap) => gap.replace(/\t/g, "    ").replace(/ /g, "\u00a0"));
/** The other way: as it is typed and edited. */
export const plainIndent = (text) => String(text ?? "").replace(/^[ \u00a0]+/gm, (gap) => gap.replace(/\u00a0/g, " "));

export function parseMarkdownBlocks(source, lineOffset = 0) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    const at = lineOffset + i;

    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1];
      const closeRe = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
      const body = [];
      let j = i + 1;
      while (j < lines.length && !closeRe.test(lines[j])) { body.push(lines[j]); j += 1; }
      const { lang, title } = parseFenceInfo(fence[2], fence[3]);
      blocks.push({ type: lang === "mermaid" ? "mermaid" : "code", lang, title, code: body.join("\n"), line: at, endLine: lineOffset + Math.min(j, lines.length - 1) });
      i = j + 1;
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2], line: at, endLine: at });
      i += 1;
      continue;
    }
    if (HR_RE.test(line) && !LIST_RE.test(line)) { blocks.push({ type: "hr", line: at, endLine: at }); i += 1; continue; }

    if (isTableStart(line, lines[i + 1])) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map((cell) => (cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : cell.startsWith(":") ? "left" : undefined));
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes("|")) { rows.push(splitRow(lines[j])); j += 1; }
      blocks.push({ type: "table", header, align, rows, line: at, endLine: lineOffset + j - 1 });
      i = j;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const inner = [];
      let j = i;
      while (j < lines.length && lines[j].trim() && (QUOTE_RE.test(lines[j]) || (!startsBlock(lines[j], lines[j + 1]) && inner.length))) {
        inner.push(lines[j].replace(QUOTE_RE, "$1") === lines[j] ? lines[j] : lines[j].match(QUOTE_RE)[1]);
        j += 1;
      }
      blocks.push({ type: "quote", children: parseMarkdownBlocks(inner.join("\n"), at), line: at, endLine: lineOffset + j - 1 });
      i = j;
      continue;
    }

    const listMatch = line.match(LIST_RE);
    if (listMatch) {
      const items = [];
      let j = i;
      while (j < lines.length) {
        const m = lines[j].match(LIST_RE);
        if (m && !HR_RE.test(lines[j])) {
          const depth = Math.floor(m[1].replace(/\t/g, "    ").length / 2);
          const ordered = /\d/.test(m[2]);
          const task = m[3].match(/^\[([ xX])\][ \t]+(.*)$/);
          items.push({
            depth, ordered, number: ordered ? parseInt(m[2], 10) : 0, line: lineOffset + j,
            checked: task ? task[1].toLowerCase() === "x" : null, text: task ? task[2] : m[3],
          });
          j += 1;
        } else if (lines[j].trim() && /^\s{2,}\S/.test(lines[j]) && items.length && !startsBlock(lines[j].trim(), lines[j + 1])) {
          items[items.length - 1].text += `\n${lines[j].trim()}`; // lazy continuation line
          j += 1;
        } else break;
      }
      blocks.push({ type: "list", items, line: at, endLine: lineOffset + j - 1 });
      i = j;
      continue;
    }

    const para = [line];
    let j = i + 1;
    let setext = 0;
    while (j < lines.length && lines[j].trim()) {
      const underline = lines[j].match(SETEXT_RE);
      if (underline && !LIST_RE.test(lines[j])) { setext = underline[1][0] === "=" ? 1 : 2; break; }
      if (startsBlock(lines[j], lines[j + 1])) break;
      para.push(lines[j]);
      j += 1;
    }
    if (setext) {
      blocks.push({ type: "heading", level: setext, text: para.map((l) => l.trim()).join(" "), line: at, endLine: lineOffset + j });
      i = j + 1;
    } else {
      blocks.push({ type: "paragraph", text: keepIndent(para.join("\n")), line: at, endLine: lineOffset + j - 1 });
      i = j;
    }
  }
  return blocks;
}

/* ------------------------------------------------------------------ outline + stats */

/** Flat heading list for the outline panel, ignoring `#` lines inside fenced code. Unique ids. */
export function extractOutline(source) {
  const seen = new Map();
  return parseMarkdownBlocks(source)
    .filter((block) => block.type === "heading")
    .map((block) => {
      const text = inlineToPlainText(parseInlineNodes(block.text));
      const base = slugify(text);
      const n = seen.get(base) || 0;
      seen.set(base, n + 1);
      return { level: block.level, text, line: block.line, id: n ? `${base}-${n}` : base };
    });
}

export function documentStats(source) {
  // A diagram embed carries its saved picture as one long base64 line; that is data, not writing.
  const text = stripColorTags(source).replace(/^svg: [A-Za-z0-9+/=]{40,}$/gm, "");
  const trimmed = text.trim();
  const words = trimmed ? (trimmed.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length : 0;
  return { characters: text.length, words, lines: text ? text.split("\n").length : 0, readingMinutes: words ? Math.max(1, Math.round(words / 220)) : 0 };
}

/** Flips the `[ ]` / `[x]` box on a source line. Returns the source unchanged when that line has no task box. */
export function toggleTaskAtLine(source, line) {
  const lines = String(source ?? "").split("\n");
  const current = lines[line];
  if (typeof current !== "string") return source;
  const next = current.replace(/^(\s*(?:[-*+]|\d{1,9}[.)])[ \t]+)\[([ xX])\]/, (_, head, mark) => `${head}[${mark === " " ? "x" : " "}]`);
  if (next === current) return source;
  lines[line] = next;
  return lines.join("\n");
}

/* ------------------------------------------------------------------ editing commands */

/**
 * Pure text edits for the toolbar / shortcuts. Each returns { value, start, end } (new text + selection).
 */
export function wrapSelection(value, start, end, before, after = before, placeholder = "text") {
  const selected = value.slice(start, end);
  // Toggle off when the selection is already wrapped.
  if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return { value: value.slice(0, start) + inner + value.slice(end), start, end: start + inner.length };
  }
  if (value.slice(start - before.length, start) === before && value.slice(end, end + after.length) === after) {
    return { value: value.slice(0, start - before.length) + selected + value.slice(end + after.length), start: start - before.length, end: end - before.length };
  }
  const body = selected || placeholder;
  const next = value.slice(0, start) + before + body + after + value.slice(end);
  return { value: next, start: start + before.length, end: start + before.length + body.length };
}

export function toggleLinePrefix(value, start, end, prefix, { numbered = false } = {}) {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const marker = numbered ? /^\d+[.)] / : null;
  const has = (l) => (numbered ? marker.test(l) : l.startsWith(prefix));
  const strip = (l) => (numbered ? l.replace(marker, "") : l.slice(prefix.length));
  const everyOn = lines.filter((l) => l.trim()).every(has);
  let n = 0;
  const out = lines.map((l) => {
    if (!l.trim()) return l;
    if (everyOn) return strip(l);
    n += 1;
    const cleaned = l.replace(/^(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/, "");
    return (numbered ? `${n}. ` : prefix) + cleaned;
  });
  const text = out.join("\n");
  return { value: value.slice(0, lineStart) + text + value.slice(lineEnd), start: lineStart, end: lineStart + text.length };
}

export function setHeadingLevel(value, start, end, level) {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = value.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(lineStart, lineEnd).split("\n").map((l) => {
    const bare = l.replace(/^#{1,6}[ \t]+/, "");
    const was = l.match(/^(#{1,6})[ \t]+/)?.[1].length || 0;
    return was === level || level === 0 ? bare : `${"#".repeat(level)} ${bare}`;
  });
  const text = lines.join("\n");
  return { value: value.slice(0, lineStart) + text + value.slice(lineEnd), start: lineStart, end: lineStart + text.length };
}

export function insertLink(value, start, end) {
  const selected = value.slice(start, end);
  if (/^https?:\/\//i.test(selected)) {
    const text = "link text";
    const next = `${value.slice(0, start)}[${text}](${selected})${value.slice(end)}`;
    return { value: next, start: start + 1, end: start + 1 + text.length };
  }
  const label = selected || "link text";
  const next = `${value.slice(0, start)}[${label}](https://)${value.slice(end)}`;
  const urlStart = start + label.length + 3;
  return { value: next, start: urlStart, end: urlStart + "https://".length };
}

export function insertBlock(value, start, end, snippet, selectInner = null) {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before && !before.endsWith("\n\n") ? (before.endsWith("\n") ? "\n" : "\n\n") : "";
  const tail = after && !after.startsWith("\n") ? "\n" : "";
  const next = before + lead + snippet + tail + after;
  const base = before.length + lead.length;
  return selectInner
    ? { value: next, start: base + selectInner[0], end: base + selectInner[1] }
    : { value: next, start: base + snippet.length, end: base + snippet.length };
}

/** Enter inside a list / quote continues it; Enter on an empty marker ends it. Returns null when not applicable. */
export function continueListOnEnter(value, caret) {
  const lineStart = value.lastIndexOf("\n", caret - 1) + 1;
  const line = value.slice(lineStart, caret);
  const m = line.match(/^(\s*)(?:([-*+])|(\d+)([.)]))[ \t]+(\[[ xX]\][ \t]+)?(.*)$/) || null;
  const q = !m ? line.match(/^(\s*>[ \t]?)(.*)$/) : null;
  if (q) {
    if (!q[2].trim()) return { value: value.slice(0, lineStart) + value.slice(caret), caret: lineStart };
    const ins = `\n${q[1]}`;
    return { value: value.slice(0, caret) + ins + value.slice(caret), caret: caret + ins.length };
  }
  if (!m) return null;
  const [, indent, bullet, num, delim, task, rest] = m;
  if (!rest.trim() && !task) return { value: value.slice(0, lineStart) + value.slice(caret), caret: lineStart }; // exit list
  if (!rest.trim() && task) return { value: value.slice(0, lineStart) + value.slice(caret), caret: lineStart };
  const marker = bullet ? bullet : `${parseInt(num, 10) + 1}${delim}`;
  const ins = `\n${indent}${marker} ${task ? "[ ] " : ""}`;
  return { value: value.slice(0, caret) + ins + value.slice(caret), caret: caret + ins.length };
}

/** Builds a downloadable file name from a title. */
export const markdownFileName = (title) => `${String(title || "document").trim().replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").slice(0, 80) || "document"}.md`;

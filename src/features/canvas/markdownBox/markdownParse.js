/**
 * Framework-free Markdown block + inline parser for the Markdown Text Box.
 * Supports: headings #-######, paragraphs, bullet / ordered / task lists, blockquotes,
 * GFM tables, fenced code, ```mermaid diagrams and horizontal rules.
 * Every block keeps its exact `raw` source so the editor can swap one block back to text.
 */

const FENCE_RE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)\s*$/;
const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const BULLET_RE = /^(\s*)([-*+])\s+(.*)$/;
const ORDERED_RE = /^(\s*)(\d{1,9})[.)]\s+(.*)$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

export const isFenceLine = (line) => FENCE_RE.test(line);
export const isListLine = (line) => BULLET_RE.test(line) || ORDERED_RE.test(line);

/** Split a table row into trimmed cells (outer pipes optional, \| is a literal pipe). */
export function splitTableRow(line) {
  let text = String(line ?? "").trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells = [];
  let current = "";
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "\\" && text[i + 1] === "|") { current += "|"; i += 1; continue; }
    if (text[i] === "|") { cells.push(current.trim()); current = ""; continue; }
    current += text[i];
  }
  cells.push(current.trim());
  return cells;
}

const looksLikeTableRow = (line) => line.includes("|") && line.trim().length > 1;

function startsNewBlock(line, next) {
  return FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line)
    || BULLET_RE.test(line) || ORDERED_RE.test(line)
    || (looksLikeTableRow(line) && next !== undefined && TABLE_SEP_RE.test(next) && next.includes("-"));
}

/** @returns {Array<object>} blocks in document order, each with `type` and `raw`. */
export function parseBlocks(source) {
  const lines = String(source ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const fence = line.match(FENCE_RE);
    if (fence) {
      const marker = fence[1];
      const lang = (fence[2] || "").toLowerCase();
      const body = [];
      let j = i + 1;
      let closed = false;
      while (j < lines.length) {
        if (new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[j])) { closed = true; break; }
        body.push(lines[j]);
        j += 1;
      }
      const end = closed ? j : lines.length - 1;
      const raw = lines.slice(i, end + 1).join("\n");
      blocks.push({ type: lang === "mermaid" ? "mermaid" : "code", lang, code: body.join("\n"), closed, raw });
      i = end + 1;
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) { blocks.push({ type: "heading", level: heading[1].length, text: heading[2], raw: line }); i += 1; continue; }

    if (HR_RE.test(line)) { blocks.push({ type: "hr", raw: line }); i += 1; continue; }

    if (looksLikeTableRow(line) && i + 1 < lines.length && TABLE_SEP_RE.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const header = splitTableRow(line);
      const align = splitTableRow(lines[i + 1]).map((cell) => (cell.startsWith(":") && cell.endsWith(":") ? "center" : cell.endsWith(":") ? "right" : "left"));
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && looksLikeTableRow(lines[j])) { rows.push(splitTableRow(lines[j])); j += 1; }
      const columns = header.length;
      blocks.push({
        type: "table",
        header,
        align: Array.from({ length: columns }, (_, c) => align[c] || "left"),
        rows: rows.map((row) => Array.from({ length: columns }, (_, c) => row[c] ?? "")),
        raw: lines.slice(i, j).join("\n"),
      });
      i = j;
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const body = [];
      let j = i;
      while (j < lines.length && QUOTE_RE.test(lines[j])) { body.push(lines[j].match(QUOTE_RE)[1]); j += 1; }
      blocks.push({ type: "quote", text: body.join("\n"), raw: lines.slice(i, j).join("\n") });
      i = j;
      continue;
    }

    if (isListLine(line)) {
      const items = [];
      let j = i;
      while (j < lines.length && lines[j].trim() && isListLine(lines[j]) ) {
        const ordered = lines[j].match(ORDERED_RE);
        const bullet = ordered ? null : lines[j].match(BULLET_RE);
        const m = ordered || bullet;
        let text = m[3];
        let checked = null;
        const task = text.match(/^\[([ xX])\]\s+(.*)$/);
        if (task) { checked = task[1] !== " "; text = task[2]; }
        const indentWidth = [...m[1]].reduce((n, ch) => n + (ch === "\t" ? 2 : 1), 0);
        items.push({ text, depth: Math.min(4, Math.floor(indentWidth / 2)), ordered: Boolean(ordered), number: ordered ? Number(ordered[2]) : null, checked });
        j += 1;
      }
      blocks.push({ type: "list", items, raw: lines.slice(i, j).join("\n") });
      i = j;
      continue;
    }

    const body = [line];
    let j = i + 1;
    while (j < lines.length && lines[j].trim() && !startsNewBlock(lines[j], lines[j + 1])) { body.push(lines[j]); j += 1; }
    blocks.push({ type: "paragraph", text: body.map((l) => l.trim()).join(" "), raw: lines.slice(i, j).join("\n") });
    i = j;
  }
  return blocks;
}

/** Raw source of each block, for the editor's block list. */
export const splitSourceBlocks = (source) => parseBlocks(source).map((block) => block.raw);

/* ------------------------------------------------------------------ inline */

const INLINE_PATTERNS = [
  { type: "code", re: /^`([^`]+)`/ },
  { type: "link", re: /^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/ },
  { type: "bolditalic", re: /^(\*\*\*|___)(?=\S)([\s\S]*?\S)\1/ },
  { type: "bold", re: /^(\*\*|__)(?=\S)([\s\S]*?\S)\1(?![*_])/ },
  { type: "strike", re: /^~~(?=\S)([\s\S]*?\S)~~/ },
  { type: "underline", re: /^<u>([\s\S]*?)<\/u>/ },
  { type: "italic", re: /^(\*|_)(?=\S)([\s\S]*?\S)\1/ },
];

/**
 * Inline Markdown -> flat styled runs: { text, bold, italic, code, strike, href }.
 * Unmatched markers stay literal, so half-typed Markdown never disappears.
 */
export function parseInline(text, base = {}) {
  const runs = [];
  const push = (value, style) => {
    if (!value) return;
    const last = runs[runs.length - 1];
    if (last && last.bold === Boolean(style.bold) && last.italic === Boolean(style.italic) && last.code === Boolean(style.code) && last.strike === Boolean(style.strike) && last.underline === Boolean(style.underline) && (last.href || null) === (style.href || null)) last.text += value;
    else runs.push({ text: value, bold: Boolean(style.bold), italic: Boolean(style.italic), code: Boolean(style.code), strike: Boolean(style.strike), underline: Boolean(style.underline), href: style.href || null });
  };
  const source = String(text ?? "");
  let buffer = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\\" && i + 1 < source.length && /[\\`*_{}[\]()#+\-.!|~>]/.test(source[i + 1])) { buffer += source[i + 1]; i += 2; continue; }
    let matched = false;
    if ("`[*_~<".includes(ch)) {
      const rest = source.slice(i);
      for (const { type, re } of INLINE_PATTERNS) {
        const m = rest.match(re);
        if (!m) continue;
        // Intraword underscores (snake_case) are not emphasis.
        if ((ch === "_") && i > 0 && /\w/.test(source[i - 1])) continue;
        push(buffer, base); buffer = "";
        if (type === "code") push(m[1], { ...base, code: true });
        else if (type === "link") runs.push(...parseInline(m[1], { ...base, href: m[2] }));
        else if (type === "bolditalic") runs.push(...parseInline(m[2], { ...base, bold: true, italic: true }));
        else if (type === "bold") runs.push(...parseInline(m[2], { ...base, bold: true }));
        else if (type === "strike") runs.push(...parseInline(m[1], { ...base, strike: true }));
        else if (type === "underline") runs.push(...parseInline(m[1], { ...base, underline: true }));
        else runs.push(...parseInline(m[2], { ...base, italic: true }));
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) { buffer += ch; i += 1; }
  }
  push(buffer, base);
  return runs;
}

/** Plain text of a run list (used by width heuristics and tests). */
export const runsToPlainText = (runs) => runs.map((run) => run.text).join("");

// Block model for the Notion-style Markdown tab. Pure (no DOM, no React) so it runs in Node tests.
//
// The tab edits a flat list of blocks. Text blocks hold INLINE markdown in `md` (so **bold** survives as text);
// the whole list round-trips to ordinary Markdown through blocksFromMarkdown / blocksToMarkdown. That Markdown
// string is what is stored on the tab, so files stay portable and the Source toggle is just a different view.

import { colorMarkdown, parseMarkdownBlocks } from "./markdownDocModel.js";
import { imageToMarkdown, parseImageLine } from "./markdownImages.js";

let counter = 0;
export const newBlockId = () => `b${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export const TEXT_TYPES = Object.freeze(["paragraph", "heading", "li", "quote"]);
export const isTextBlock = (block) => Boolean(block) && TEXT_TYPES.includes(block.type);

export function makeBlock(type, props = {}) {
  const id = props.id || newBlockId();
  switch (type) {
    case "heading": return { id, type, level: props.level || 1, md: props.md || "" };
    case "li": return { id, type, ordered: Boolean(props.ordered), number: props.number || 1, checked: props.checked ?? null, depth: props.depth || 0, md: props.md || "" };
    case "quote": return { id, type, md: props.md || "" };
    case "code": return { id, type, lang: props.lang || "", code: props.code || "" };
    case "hr": return { id, type };
    case "image": return { id, type, src: props.src || "", alt: props.alt || "", width: props.width || null };
    case "table": return {
      id, type,
      header: props.header || ["", ""], align: props.align || [], rows: props.rows || [["", ""]],
    };
    default: return { id, type: "paragraph", md: props.md || "" };
  }
}

/** Keeps the list usable: never empty, and never ends on a block you cannot type after. */
export function ensureBlocks(blocks) {
  const list = Array.isArray(blocks) ? blocks.filter(Boolean) : [];
  if (!list.length) return [makeBlock("paragraph")];
  const last = list[list.length - 1];
  return last.type === "code" || last.type === "hr" || last.type === "table" || last.type === "image" ? [...list, makeBlock("paragraph")] : list;
}

/* ------------------------------------------------------------------ markdown <-> blocks */

export function blocksFromMarkdown(text) {
  const source = String(text ?? "").replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  const out = [];
  for (const b of parseMarkdownBlocks(source)) {
    if (b.type === "heading") out.push(makeBlock("heading", { level: b.level, md: b.text }));
    else if (b.type === "paragraph") {
      const image = parseImageLine(b.text); // a line that is only an image becomes an image block
      out.push(image ? makeBlock("image", image) : makeBlock("paragraph", { md: b.text }));
    } else if (b.type === "hr") out.push(makeBlock("hr"));
    else if (b.type === "code" || b.type === "mermaid") out.push(makeBlock("code", { lang: b.lang, code: b.code }));
    else if (b.type === "table") {
      const width = b.header.length;
      out.push(makeBlock("table", { header: b.header, align: b.align, rows: b.rows.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? "")) }));
    } else if (b.type === "list") {
      for (const item of b.items) out.push(makeBlock("li", { ordered: item.ordered, number: item.number, checked: item.checked, depth: item.depth, md: item.text }));
    } else if (b.type === "quote") {
      let current = [];
      const flush = () => { if (current.length) { out.push(makeBlock("quote", { md: current.join("\n") })); current = []; } };
      for (const line of lines.slice(b.line, b.endLine + 1)) {
        const bare = line.replace(/^ {0,3}> ?/, "");
        if (!bare.trim()) flush(); else current.push(bare);
      }
      flush();
    }
  }
  return ensureBlocks(out);
}

/** Display + serialisation markers for list runs: Map(id -> "•" | "◦" | "3."). Ordered runs count per depth. */
export function listLabels(blocks) {
  const map = new Map();
  let counters = [];
  for (const b of blocks) {
    if (b.type !== "li") { counters = []; continue; }
    if (b.ordered) {
      counters.length = Math.min(counters.length, b.depth + 1);
      counters[b.depth] = counters[b.depth] === undefined ? (b.number || 1) : counters[b.depth] + 1;
      map.set(b.id, `${counters[b.depth]}.`);
    } else {
      counters.length = Math.min(counters.length, b.depth);
      map.set(b.id, b.depth % 2 ? "◦" : "•");
    }
  }
  return map;
}

const escCell = (cell) => String(cell ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
const tableRow = (cells) => `| ${cells.map(escCell).join(" | ")} |`;

export function blocksToMarkdown(blocks) {
  const labels = listLabels(blocks);
  let out = "";
  let prev = null;
  for (const b of blocks) {
    let text;
    if (b.type === "paragraph") { if (!b.md.trim()) continue; text = b.md; }
    else if (b.type === "heading") text = `${"#".repeat(b.level)} ${b.md}`.trimEnd();
    else if (b.type === "li") {
      const marker = b.ordered ? labels.get(b.id) : "-";
      text = `${"  ".repeat(b.depth)}${marker} ${b.checked === null ? "" : b.checked ? "[x] " : "[ ] "}${b.md}`.trimEnd();
    } else if (b.type === "quote") text = b.md.split("\n").map((line) => (line ? `> ${line}` : ">")).join("\n");
    else if (b.type === "code") {
      const fence = b.code.includes("```") ? "~~~" : "```";
      text = `${fence}${b.lang}\n${b.code}\n${fence}`;
    } else if (b.type === "hr") text = "---";
    else if (b.type === "image") { if (!b.src) continue; text = imageToMarkdown(b); }
    else if (b.type === "table") {
      const sep = b.header.map((_, c) => ({ center: ":---:", right: "---:", left: ":---" }[b.align[c]] || "---"));
      text = [tableRow(b.header), tableRow(sep), ...b.rows.map((r) => tableRow(b.header.map((_, c) => r[c] ?? "")))].join("\n");
    } else continue;
    const sameRun = prev && prev.type === "li" && b.type === "li" && (b.depth > 0 || prev.ordered === b.ordered); // a bullet list and a numbered list are two lists
    const joiner = !prev ? "" : sameRun ? "\n" : prev.type === "quote" && b.type === "quote" ? "\n>\n" : "\n\n";
    out += joiner + text;
    prev = b;
  }
  return out ? `${out}\n` : "";
}

/* ------------------------------------------------------------------ typing shortcuts */

const clean = (raw) => String(raw ?? "").replace(/\u00a0/g, " ").replace(/\u200b/g, "");

/** Text typed at the start of a paragraph that turns it into another block ("# ", "- ", "1. ", "[] ", "> "). */
export function detectBlockShortcut(raw) {
  const t = clean(raw);
  let m;
  if ((m = t.match(/^(#{1,6}) $/))) return { type: "heading", level: m[1].length };
  if (/^(?:[-*+] )?\[ ?\] $/.test(t)) return { type: "li", ordered: false, checked: false };
  if (/^(?:[-*+] )?\[[xX]\] $/.test(t)) return { type: "li", ordered: false, checked: true };
  if (/^[-*+] $/.test(t)) return { type: "li", ordered: false, checked: null };
  if ((m = t.match(/^(\d{1,9})[.)] $/))) return { type: "li", ordered: true, number: Number(m[1]), checked: null };
  if (/^> $/.test(t)) return { type: "quote" };
  return null;
}

/** "[] " typed at the start of a list item makes it a task. */
export function detectTaskShortcut(raw) {
  const t = clean(raw);
  if (/^\[ ?\] $/.test(t)) return false;
  if (/^\[[xX]\] $/.test(t)) return true;
  return null;
}

/** Pressing Enter on "```lang" or "---" makes a code block / divider. */
export function detectEnterShortcut(raw) {
  const t = clean(raw).trim();
  let m;
  if ((m = t.match(/^```(\S*)$/))) return { type: "code", lang: m[1].toLowerCase() };
  if (/^(---|\*\*\*|___)$/.test(t)) return { type: "hr" };
  return null;
}

/* ------------------------------------------------------------------ operations (all immutable) */

const indexOfId = (blocks, id) => blocks.findIndex((b) => b.id === id);
export const replaceBlock = (blocks, id, patch) => blocks.map((b) => (b.id === id ? { ...b, ...patch } : b));

/** Turns a block into another type, keeping its text. spec: { type, level?, ordered?, number?, checked?, lang?, code?, md? }. */
export function convertBlock(blocks, id, spec) {
  const i = indexOfId(blocks, id);
  if (i < 0) return blocks;
  const old = blocks[i];
  const text = spec.md !== undefined ? spec.md : old.type === "code" ? old.code : old.md ?? "";
  let next;
  switch (spec.type) {
    case "code": next = makeBlock("code", { id, lang: spec.lang ?? "", code: spec.code ?? text }); break;
    case "hr": next = makeBlock("hr", { id }); break;
    case "image": next = makeBlock("image", { id, src: spec.src, alt: spec.alt, width: spec.width }); break;
    case "table": next = makeBlock("table", { id }); break;
    case "heading": next = makeBlock("heading", { id, level: spec.level || 1, md: text }); break;
    case "li": next = makeBlock("li", { id, ordered: spec.ordered, number: spec.number, checked: spec.checked ?? null, depth: old.type === "li" ? old.depth : 0, md: text }); break;
    default: next = makeBlock(spec.type, { id, md: text });
  }
  const list = [...blocks];
  list[i] = next;
  return ensureBlocks(list);
}

export function insertAfter(blocks, id, newBlocks) {
  const i = indexOfId(blocks, id);
  const list = [...blocks];
  list.splice(i < 0 ? list.length : i + 1, 0, ...newBlocks);
  return ensureBlocks(list);
}

export function removeBlock(blocks, id) {
  return ensureBlocks(blocks.filter((b) => b.id !== id));
}

/** Enter inside a block. Returns { blocks, focus: { key, pos } }. */
export function splitBlock(blocks, id, before, after) {
  const i = indexOfId(blocks, id);
  const b = blocks[i];
  if (!b) return null;
  if ((b.type === "li" || b.type === "quote") && !before && !after) {
    if (b.type === "li" && b.depth > 0) return { blocks: replaceBlock(blocks, id, { depth: b.depth - 1 }), focus: { key: id, pos: "start" } };
    return { blocks: convertBlock(blocks, id, { type: "paragraph", md: "" }), focus: { key: id, pos: "start" } };
  }
  if (b.type === "heading" && !before && after) {
    const empty = makeBlock("paragraph");
    const list = [...blocks];
    list.splice(i, 0, empty);
    return { blocks: list, focus: { key: id, pos: "start" } };
  }
  let nb;
  if (b.type === "li") nb = makeBlock("li", { ordered: b.ordered, number: (b.number || 1) + 1, checked: b.checked === null ? null : false, depth: b.depth, md: after });
  else if (b.type === "quote") nb = makeBlock("quote", { md: after });
  else nb = makeBlock("paragraph", { md: after });
  const list = [...blocks];
  list[i] = { ...b, md: before };
  list.splice(i + 1, 0, nb);
  return { blocks: list, focus: { key: nb.id, pos: "start" } };
}

/** Backspace at the very start of a block. Returns null when nothing should change. `join: true` = caret goes to the seam. */
export function backspaceAtStart(blocks, id) {
  const i = indexOfId(blocks, id);
  const b = blocks[i];
  if (!b) return null;
  if (b.type === "li" && b.depth > 0) return { blocks: replaceBlock(blocks, id, { depth: b.depth - 1 }), focus: { key: id, pos: "start" } };
  if (b.type === "heading" || b.type === "li" || b.type === "quote") {
    return { blocks: convertBlock(blocks, id, { type: "paragraph" }), focus: { key: id, pos: "start" } };
  }
  if (b.type !== "paragraph" || i === 0) return null;
  const prev = blocks[i - 1];
  if (isTextBlock(prev)) {
    const list = blocks.filter((x) => x.id !== id);
    list[i - 1] = { ...prev, md: prev.md + b.md };
    return { blocks: list, focus: { key: prev.id, pos: "start" }, join: prev.id };
  }
  if (prev.type === "hr") return { blocks: blocks.filter((x) => x.id !== prev.id), focus: { key: id, pos: "start" } };
  if (!b.md) return { blocks: blocks.filter((x) => x.id !== id), focus: { key: prev.id, pos: "end" } };
  return { blocks, focus: { key: prev.type === "table" ? `${prev.id}:${prev.rows.length - 1}:0` : prev.id, pos: "end" } };
}

/** Delete at the very end of a block: pull the next text block up into this one. */
export function mergeNext(blocks, id) {
  const i = indexOfId(blocks, id);
  const b = blocks[i];
  const next = blocks[i + 1];
  if (!isTextBlock(b) || !next) return null;
  if (next.type === "hr") return { blocks: blocks.filter((x) => x.id !== next.id), focus: { key: id, pos: "end" } };
  if (!isTextBlock(next)) return null;
  const list = blocks.filter((x) => x.id !== next.id);
  list[i] = { ...b, md: b.md + next.md };
  return { blocks: list, focus: { key: id, pos: "end" }, join: id };
}

export function indentListItem(blocks, id, delta) {
  const i = indexOfId(blocks, id);
  const b = blocks[i];
  if (!b || b.type !== "li") return blocks;
  const prev = blocks[i - 1];
  const max = prev && prev.type === "li" ? prev.depth + 1 : 0;
  const depth = Math.max(0, Math.min(delta > 0 ? max : 6, b.depth + delta));
  return depth === b.depth ? blocks : replaceBlock(blocks, id, { depth });
}

/** Multi-line paste: splices parsed Markdown blocks in at the caret. */
export function pasteBlocks(blocks, id, before, after, text) {
  const i = indexOfId(blocks, id);
  const cur = blocks[i];
  if (!cur) return null;
  const mid = blocksFromMarkdown(text).filter((b, n, all) => !(b.type === "paragraph" && !b.md && n === all.length - 1 && all.length > 1));
  const pieces = [];
  if (before.trim() || (!isTextBlock(cur))) pieces.push({ ...cur, md: before });
  pieces.push(...mid);
  const tail = after.trim() ? makeBlock(cur.type === "li" ? "li" : "paragraph", { ...(cur.type === "li" ? cur : {}), md: after, checked: cur.type === "li" && cur.checked !== null ? false : null }) : null;
  if (tail) pieces.push(tail);
  const list = [...blocks.slice(0, i), ...pieces, ...blocks.slice(i + 1)];
  const lastMid = mid[mid.length - 1];
  return { blocks: ensureBlocks(list), focus: { key: lastMid.type === "table" ? `${lastMid.id}:-1:0` : lastMid.id, pos: "end" } };
}

/** Removes everything between two caret positions that sit in different text blocks (cross-block delete). */
export function mergeRange(blocks, startId, endId, before, after) {
  const s = indexOfId(blocks, startId);
  const e = indexOfId(blocks, endId);
  if (s < 0 || e < 0 || e <= s) return null;
  const startBlock = blocks[s];
  if (!isTextBlock(startBlock) || !isTextBlock(blocks[e])) return null;
  const list = [...blocks.slice(0, s), { ...startBlock, md: before + after }, ...blocks.slice(e + 1)];
  return { blocks: ensureBlocks(list), focus: { key: startId, pos: "keep" } };
}

/**
 * Deletes everything from `startId` to `endId` (inclusive of both ends' selected parts). Text blocks at the ends keep
 * their unselected head / tail and are joined; a divider, image, table or code block at an end goes entirely.
 * `head` / `tail` are the Markdown left of the selection start / right of the selection end; `caret` is where the caret lands.
 */
export function removeBlockRange(blocks, startId, endId, head, tail, { startText, endText, caret = 0 } = {}) {
  const s = indexOfId(blocks, startId);
  const e = indexOfId(blocks, endId);
  if (s < 0 || e < 0 || e <= s) return null;
  const keep = [];
  let focus = null;
  if (startText && endText) { keep.push({ ...blocks[s], md: head + tail }); focus = { key: startId, pos: caret }; }
  else if (startText) { keep.push({ ...blocks[s], md: head }); focus = { key: startId, pos: caret }; }
  else if (endText) { keep.push({ ...blocks[e], md: tail }); focus = { key: endId, pos: "start" }; }
  const list = ensureBlocks([...blocks.slice(0, s), ...keep, ...blocks.slice(e + 1)]);
  return { blocks: list, focus: focus || { key: list[Math.min(s, list.length - 1)].id, pos: "start" } };
}

/** Colours every text block (and table cell) at once - what "select all, then pick a colour" does. */
export function colorAllBlocks(blocks, patch) {
  const paint = (md) => colorMarkdown(md, patch);
  return blocks.map((b) => {
    if (isTextBlock(b)) return { ...b, md: paint(b.md) };
    if (b.type === "table") return { ...b, header: b.header.map(paint), rows: b.rows.map((r) => r.map(paint)) };
    return b;
  });
}

/* ------------------------------------------------------------------ tables */

export function updateTableCell(blocks, id, r, c, md) {
  return blocks.map((b) => {
    if (b.id !== id || b.type !== "table") return b;
    if (r < 0) return { ...b, header: b.header.map((h, i) => (i === c ? md : h)) };
    return { ...b, rows: b.rows.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? md : cell)) : row)) };
  });
}
export const addTableRow = (blocks, id, at = Infinity) => blocks.map((b) => {
  if (b.id !== id || b.type !== "table") return b;
  const rows = [...b.rows];
  rows.splice(Math.min(at, rows.length), 0, b.header.map(() => ""));
  return { ...b, rows };
});
export const addTableColumn = (blocks, id) => blocks.map((b) => (b.id === id && b.type === "table"
  ? { ...b, header: [...b.header, ""], align: [...b.align], rows: b.rows.map((r) => [...r, ""]) } : b));
export const removeTableRow = (blocks, id, r) => blocks.map((b) => (b.id === id && b.type === "table" && b.rows.length > 1
  ? { ...b, rows: b.rows.filter((_, i) => i !== r) } : b));
export const removeTableColumn = (blocks, id, c) => blocks.map((b) => (b.id === id && b.type === "table" && b.header.length > 1
  ? { ...b, header: b.header.filter((_, i) => i !== c), align: b.align.filter((_, i) => i !== c), rows: b.rows.map((r) => r.filter((_, i) => i !== c)) } : b));

/** Headings for the outline panel, straight from the blocks. */
export const outlineFromBlocks = (blocks, plain) => blocks
  .filter((b) => b.type === "heading")
  .map((b) => ({ id: b.id, level: b.level, text: plain(b.md) }));

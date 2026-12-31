// Block model for the Notion-style Markdown tab. Pure (no DOM, no React) so it runs in Node tests.
//
// The tab edits a flat list of blocks. Text blocks hold INLINE markdown in `md` (so **bold** survives as text);
// the whole list round-trips to ordinary Markdown through blocksFromMarkdown / blocksToMarkdown. That Markdown
// string is what is stored on the tab, so files stay portable and the Source toggle is just a different view.

import { colorMarkdown, isFontId, keepIndent, parseMarkdownBlocks, plainIndent } from "./markdownDocModel.js";
import { imageToMarkdown, parseImageLine } from "./markdownImages.js";
import { ANCHOR_LINE_RE, anchorComment, makeAnchorId } from "../links/anchors.js";

let counter = 0;
export const newBlockId = () => `b${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export const TEXT_TYPES = Object.freeze(["paragraph", "heading", "li", "quote"]);

/** GitHub-style alerts: `> [!NOTE]` on the first line of a block quote. They stay valid Markdown everywhere else. */
export const CALLOUT_KINDS = Object.freeze(["note", "tip", "important", "warning", "caution"]);
const CALLOUT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;
export const isCalloutKind = (kind) => CALLOUT_KINDS.includes(kind);
export const isTextBlock = (block) => Boolean(block) && TEXT_TYPES.includes(block.type);

export function makeBlock(type, props = {}) {
  const id = props.id || newBlockId();
  switch (type) {
    case "heading": return { id, type, level: props.level || 1, md: props.md || "" };
    case "li": return { id, type, ordered: Boolean(props.ordered), number: props.number || 1, checked: props.checked ?? null, depth: props.depth || 0, md: props.md || "" };
    case "quote": return { id, type, md: props.md || "", callout: isCalloutKind(props.callout) ? props.callout : null };
    case "code": return { id, type, lang: props.lang || "", code: props.code || "", ...(props.title ? { title: String(props.title) } : {}) };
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

// Empty lines are kept: one blank line only separates two blocks, every further one is an empty paragraph. The same
// holds inside a quote for its ">" lines. (Other Markdown programs show any number of blank lines as one.)
const ENDS_WITH_EMPTY = new Set(["code", "hr", "table", "image"]); // ensureBlocks adds the paragraph after these
const isEmptyParagraph = (b) => b.type === "paragraph" && !b.md.trim();
/** Blank lines inside one block (Shift+Enter twice) are read back as empty blocks of their own: one newline more. */
const spreadBlankLines = (md) => md.replace(/\n(?:[^\S\n]*\n)+/g, (run) => "\n".repeat(run.split("\n").length));

export function blocksFromMarkdown(text) {
  // Link anchors (`<!-- ^a1b2 -->` on the line above a block) are blanked out so they never become a paragraph, and
  // handed to the block that starts on the next line. Line numbers stay the same.
  const anchorAt = new Map();
  const source = String(text ?? "").replace(/\r\n?/g, "\n").split("\n").map((line, n) => {
    const found = line.match(ANCHOR_LINE_RE);
    if (!found) return line;
    anchorAt.set(n, found[1]);
    return "";
  }).join("\n");
  const lines = source.split("\n");
  const out = [];
  const addEmpty = (from, to, separators) => {
    let count = -separators;
    for (let n = from; n < to; n += 1) if (!anchorAt.has(n)) count += 1;
    for (; count > 0; count -= 1) out.push(makeBlock("paragraph"));
  };
  let end = 0; // the first line after the block before
  for (const b of parseMarkdownBlocks(source)) {
    addEmpty(end, b.line, end ? 1 : 0);
    end = b.endLine + 1;
    const before = out.length;
    if (b.type === "heading") out.push(makeBlock("heading", { level: b.level, md: b.text }));
    else if (b.type === "paragraph") {
      const image = parseImageLine(b.text); // a line that is only an image becomes an image block
      out.push(image ? makeBlock("image", image) : makeBlock("paragraph", { md: plainIndent(b.text) }));
    } else if (b.type === "hr") out.push(makeBlock("hr"));
    else if (b.type === "code" || b.type === "mermaid") out.push(makeBlock("code", { lang: b.lang, code: b.code, title: b.title }));
    else if (b.type === "table") {
      const width = b.header.length;
      out.push(makeBlock("table", { header: b.header, align: b.align, rows: b.rows.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? "")) }));
    } else if (b.type === "list") {
      for (const item of b.items) out.push(makeBlock("li", { ordered: item.ordered, number: item.number, checked: item.checked, depth: item.depth, md: plainIndent(item.text) }));
    } else if (b.type === "quote") {
      let current = [];
      let blank = 0;
      const first = out.length;
      const addBlank = (separators) => { for (; blank > separators; blank -= 1) out.push(makeBlock("quote")); blank = 0; };
      const flush = () => {
        if (!current.length) return;
        addBlank(out.length > first ? 1 : 0);
        const head = current[0].match(CALLOUT_RE);
        if (head) out.push(makeBlock("quote", { callout: head[1].toLowerCase(), md: [head[2], ...current.slice(1)].filter((line, n) => n > 0 || line).join("\n") }));
        else out.push(makeBlock("quote", { md: current.join("\n") }));
        current = [];
      };
      for (const line of lines.slice(b.line, b.endLine + 1)) {
        const bare = line.replace(/^ {0,3}> ?/, "");
        if (!bare.trim()) { flush(); blank += 1; } else current.push(bare);
      }
      flush();
      addBlank(0);
    }
    const anchor = anchorAt.get(b.line - 1);
    if (anchor && out.length > before && out[before].type !== "li") out[before].anchor = anchor;
  }
  if (end) addEmpty(end, lines.length, 1);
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
      // A nested run always starts at 1 (its stored `number` is stale: it was copied from the sibling it was split from).
      // Only a top-level run honours its own start number ("5. " typed on purpose).
      counters[b.depth] = counters[b.depth] === undefined ? (b.depth > 0 ? 1 : (b.number || 1)) : counters[b.depth] + 1;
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
  let empty = 0; // empty paragraphs since `prev`
  let quoted = false; // the run of quotes `prev` belongs to has text already
  for (const b of blocks) {
    let text;
    if (isEmptyParagraph(b)) { empty += 1; continue; }
    if (b.type === "paragraph") text = keepIndent(spreadBlankLines(b.md));
    else if (b.type === "heading") text = `${"#".repeat(b.level)} ${b.md.trimEnd()}`;
    else if (b.type === "li") {
      const marker = b.ordered ? labels.get(b.id) : "-";
      text = `${"  ".repeat(b.depth)}${marker} ${b.checked === null ? "" : b.checked ? "[x] " : "[ ] "}${keepIndent(b.md.trimEnd())}`;
    } else if (b.type === "quote") {
      const callout = isCalloutKind(b.callout);
      const lines = callout && !b.md ? [] : spreadBlankLines(b.md).split("\n").map((line) => (line ? `> ${line}` : ">"));
      if (callout) lines.unshift(`> [!${b.callout.toUpperCase()}]`);
      text = lines.join("\n");
    } else if (b.type === "code") {
      const fence = b.code.includes("```") ? "~~~" : "```";
      // A file name goes on the fence line as title="…" (quotes, backticks and line breaks are never stored in it).
      const title = String(b.title || "").replace(/[\r\n"`]/g, "").trim();
      text = `${fence}${b.lang}${title ? ` title="${title}"` : ""}\n${b.code}\n${fence}`;
    } else if (b.type === "hr") text = "---";
    else if (b.type === "image") { if (!b.src) continue; text = imageToMarkdown(b); }
    else if (b.type === "table") {
      const sep = b.header.map((_, c) => ({ center: ":---:", right: "---:", left: ":---" }[b.align[c]] || "---"));
      text = [tableRow(b.header), tableRow(sep), ...b.rows.map((r) => tableRow(b.header.map((_, c) => r[c] ?? "")))].join("\n");
    } else continue;
    if (b.anchor && b.type !== "li") text = `${anchorComment(b.anchor)}\n${text}`;
    const sameRun = prev && prev.type === "li" && b.type === "li" && (b.depth > 0 || prev.ordered === b.ordered); // a bullet list and a numbered list are two lists
    const sameQuote = prev?.type === "quote" && b.type === "quote" && !empty;
    const emptyQuote = b.type === "quote" && !b.callout && !b.md.trim();
    const joiner = !prev ? "" : sameRun && !empty ? "\n" : sameQuote ? (quoted && !emptyQuote ? "\n>\n" : "\n") : "\n\n";
    out += joiner + "\n".repeat(empty) + text;
    quoted = (sameQuote && quoted) || !emptyQuote;
    prev = b;
    empty = 0;
  }
  if (!out) return "";
  return `${out}\n${"\n".repeat(empty === 1 && ENDS_WITH_EMPTY.has(prev.type) ? 0 : empty)}`;
}

/* ------------------------------------------------------------------ typing shortcuts */

const clean = (raw) => String(raw ?? "").replace(/\u00a0/g, " ").replace(/\u200b/g, "");

/** Text typed at the start of a paragraph that turns it into another block ("# ", "- ", "1. ", "[] ", "> ", "```"). */
export function detectBlockShortcut(raw) {
  const t = clean(raw);
  let m;
  if ((m = t.match(/^(#{1,6}) $/))) return { type: "heading", level: m[1].length };
  if (/^(?:[-*+] )?\[ ?\] $/.test(t)) return { type: "li", ordered: false, checked: false };
  if (/^(?:[-*+] )?\[[xX]\] $/.test(t)) return { type: "li", ordered: false, checked: true };
  if (/^[-*+] $/.test(t)) return { type: "li", ordered: false, checked: null };
  if ((m = t.match(/^(\d{1,9})[.)] $/))) return { type: "li", ordered: true, number: Number(m[1]), checked: null };
  if (/^> $/.test(t)) return { type: "quote" };
  if (t === "```") return { type: "code", lang: "" };
  return null;
}

/** The code in a text of several lines between two single backticks, or null. Blank lines at either end are not part of it. */
export function codeBetweenTicks(raw) {
  const t = clean(raw).trim();
  if (!/^`(?!`)[\s\S]*\n[\s\S]*[^`]`$/.test(t) && !/^`(?!`)[\s\S]*\n`$/.test(t)) return null;
  const code = t.slice(1, -1).replace(/^(?:[^\S\n]*\n)+/, "").trimEnd();
  return code && code.split("`").length % 2 ? code : null;
}

/**
 * A single backtick typed at the end of paragraph `id` closes one that starts this paragraph or one above it: all the
 * lines in between become one code block. `textOf(id)` is a paragraph as it was typed.
 */
export function closeTickBlock(blocks, id, textOf) {
  const to = blocks.findIndex((b) => b.id === id);
  const lines = [];
  const typed = clean(textOf(id)).split("\n").at(-1).trim();
  if (/[\s([{=,:+]`$/.test(typed)) return null; // "x = `" opens a text inside the code
  for (let from = to; from >= 0 && blocks[from].type === "paragraph"; from -= 1) {
    const line = clean(textOf(blocks[from].id));
    lines.unshift(line);
    if (!/^\s*`(?!`)/.test(line) || (from === to && !line.includes("\n"))) continue;
    const code = codeBetweenTicks(lines.join("\n"));
    if (code === null) return null;
    const next = blocks[to + 1];
    const after = next?.type === "paragraph" && !next.md ? next : makeBlock("paragraph");
    return {
      blocks: [...blocks.slice(0, from), makeBlock("code", { lang: "", code }), after, ...blocks.slice(after === next ? to + 2 : to + 1)],
      focus: { key: after.id, pos: "start" },
    };
  }
  return null;
}

/** "[] " typed at the start of a list item makes it a task. */
export function detectTaskShortcut(raw) {
  const t = clean(raw);
  if (/^\[ ?\] $/.test(t)) return false;
  if (/^\[[xX]\] $/.test(t)) return true;
  return null;
}

/** The same marks typed in front of text that is already there. `raw` is what stands before the caret. */
export function detectShortcutInFront(block, raw) {
  const spec = detectBlockShortcut(raw);
  if (block.type === "paragraph") return spec;
  if (block.type === "heading") return spec?.type === "heading" ? spec : null; // "1. " numbers a heading, it does not end it
  if (block.type !== "li") return null;
  const checked = detectTaskShortcut(raw);
  if (checked !== null) return { type: "li", ordered: false, checked };
  return spec?.type === "heading" || (spec?.type === "li" && spec.ordered !== block.ordered) ? spec : null;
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
/**
 * Splits a block's inline Markdown at its line breaks, one string per non-empty line. A colour / font run that spans a
 * break is closed at the end of its line and reopened on the next, so every line stays valid on its own.
 */
export function splitMdLines(md) {
  const open = [];
  const out = [];
  String(md ?? "").split("\n").forEach((line) => {
    const prefix = open.join("");
    for (const m of line.matchAll(/<span\b[^>]*>|<u>|<\/span>|<\/u>/gi)) {
      if (m[0].startsWith("</")) open.pop(); else open.push(m[0]);
    }
    const closing = open.map((tag) => (/^<u>$/i.test(tag) ? "</u>" : "</span>")).reverse().join("");
    if (line.trim()) out.push(`${prefix}${line}${closing}`);
  });
  return out;
}

const GLYPH_RE = /^[•·◦▪‣∙●○] ?\S/;
const GLYPH_STRIP_RE = /^((?:<[^>]+>)*)[•·◦▪‣∙●○] ?/;

export function convertBlock(blocks, id, spec) {
  const i = indexOfId(blocks, id);
  if (i < 0) return blocks;
  const old = blocks[i];
  const text = spec.md !== undefined ? spec.md : old.type === "code" ? old.code : old.md ?? "";
  let next;
  // A paragraph holding several lines (soft line breaks) becomes one list item per line, not one item with a ragged tail.
  if (spec.type === "li" && spec.md === undefined && old.type !== "li" && old.type !== "code" && typeof old.md === "string" && old.md.includes("\n")) {
    const lines = splitMdLines(old.md);
    if (lines.length > 1) {
      // Lines that start with a typed bullet glyph ("• x") are sub-points of the plain line above them: they become
      // nested bullets with the glyph removed, instead of numbered items that still carry a literal "•".
      const glyph = (md) => GLYPH_RE.test(md.replace(/^(?:<[^>]+>)*/, ""));
      const hasParent = !glyph(lines[0]);
      let top = 0;
      const items = lines.map((raw, n) => {
        const nested = hasParent && n > 0 && glyph(raw);
        const md = glyph(raw) ? raw.replace(GLYPH_STRIP_RE, "$1") : raw;
        const item = nested
          ? makeBlock("li", { ordered: false, checked: null, depth: 1, md })
          : makeBlock("li", { ...(n === 0 ? { id } : {}), ordered: spec.ordered, number: spec.ordered ? (spec.number ?? 1) + top : spec.number, checked: spec.checked ?? null, depth: 0, md });
        if (!nested) top += 1;
        return item;
      });
      return ensureBlocks([...blocks.slice(0, i), ...items, ...blocks.slice(i + 1)]);
    }
  }
  switch (spec.type) {
    case "code": next = makeBlock("code", { id, lang: spec.lang ?? "", code: spec.code ?? text }); break;
    case "hr": next = makeBlock("hr", { id }); break;
    case "image": next = makeBlock("image", { id, src: spec.src, alt: spec.alt, width: spec.width }); break;
    case "table": next = makeBlock("table", { id }); break;
    case "heading": next = makeBlock("heading", { id, level: spec.level || 1, md: text }); break;
    case "li": next = makeBlock("li", { id, ordered: spec.ordered, number: spec.number, checked: spec.checked ?? null, depth: old.type === "li" ? old.depth : 0, md: text }); break;
    case "quote": next = makeBlock("quote", { id, md: text, callout: spec.callout ?? null }); break;
    default: next = makeBlock(spec.type, { id, md: text });
  }
  if (old.anchor && next.type !== "li") next.anchor = old.anchor;
  const list = [...blocks];
  list[i] = next;
  // Taking an item out of a numbered list (Backspace / Enter on an empty item) must not leave the items below it
  // counting on from the old number: the first one after the gap starts a new run at 1.
  if (old.type === "li" && old.ordered && !(next.type === "li" && next.ordered && next.depth === old.depth)) {
    const after = list[i + 1];
    if (after && after.type === "li" && after.ordered && after.depth === old.depth) list[i + 1] = { ...after, number: 1 };
  }
  return ensureBlocks(list);
}

/** The same for several blocks in one step. Numbered items count on from the first one. */
export function convertBlocks(blocks, ids, spec) {
  let next = blocks;
  ids.forEach((id, index) => { next = convertBlock(next, id, spec.type === "li" && spec.ordered && index ? { ...spec, number: undefined } : spec); });
  return next;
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

/** Copies a block (and the list items nested under it) right below itself, with fresh ids. Returns { blocks, copyId } or null. */
export function duplicateBlock(blocks, id) {
  const i = indexOfId(blocks, id);
  if (i < 0) return null;
  const [start, end] = blockSpan(blocks, i);
  const copies = blocks.slice(start, end).map((b) => ({
    ...b,
    id: newBlockId(),
    ...(b.type === "table" ? { header: [...b.header], align: [...(b.align || [])], rows: b.rows.map((row) => [...row]) } : {}),
  }));
  const list = [...blocks.slice(0, end), ...copies, ...blocks.slice(end)];
  return { blocks: ensureBlocks(list), copyId: copies[0].id };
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
  else if (b.type === "quote") nb = makeBlock(b.callout ? "paragraph" : "quote", { md: after });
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
  if (depth === b.depth) return blocks;
  return replaceBlock(blocks, id, depth > b.depth && b.ordered ? { depth, number: 1 } : { depth });
}

/**
 * Branch layout for the outline tree. `levels` are the headings' levels in document order. Each heading hangs off the
 * nearest earlier heading with a smaller level (so an H1 followed by an H3 is one step deeper, not two). Returns, per
 * heading, its tree `depth`, whether it `hasChildren`, whether it is the `first` root, and the `lines` to draw in its
 * row as { c: column, kind: "full" | "up" | "down" } plus `elbow` (a curved branch in column depth-1) for non-roots.
 * Column c is the x of depth-c dots: a heading at depth d >= 1 branches off column d-1 and its dot sits in column d.
 */
export function outlineGuides(levels) {
  const n = levels.length;
  const depth = [];
  const ancestors = []; // per item: indices of its ancestors, root first
  const stack = [];
  levels.forEach((level, i) => {
    while (stack.length && levels[stack[stack.length - 1]] >= level) stack.pop();
    depth[i] = stack.length;
    ancestors[i] = stack.slice();
    stack.push(i);
  });
  const hasChildren = (i) => i + 1 < n && depth[i + 1] > depth[i];
  const isLast = (i) => {
    for (let j = i + 1; j < n; j += 1) if (depth[j] <= depth[i]) return depth[j] < depth[i];
    return true;
  };
  return levels.map((_, i) => {
    const d = depth[i];
    const lines = [];
    const kids = hasChildren(i);
    if (d === 0) {
      if (i > 0) lines.push({ c: 0, kind: "up" });
      if (kids || !isLast(i)) lines.push({ c: 0, kind: "down" });
      return { depth: 0, hasChildren: kids, elbow: false, lines };
    }
    const root = ancestors[i][0];
    // columns of the ancestors' sibling chains that keep running past this row
    for (let k = 1; k < d; k += 1) {
      const running = !isLast(ancestors[i][k]) || (k === 1 && !isLast(root));
      if (running) lines.push({ c: k - 1, kind: "full" });
    }
    if (!isLast(i) || (d === 1 && !isLast(root))) lines.push({ c: d - 1, kind: "down" });
    if (kids) lines.push({ c: d, kind: "down" });
    return { depth: d, hasChildren: kids, elbow: true, lines };
  });
}

/**
 * Puts pasted text in the page's active ("typing") font: every text block that has content and no font of its own
 * is wrapped in that font's run. Code, tables, images and dividers are left alone. `ff` null / "default" changes nothing.
 */
export function withTypingFont(blocks, ff) {
  if (!ff || ff === "default") return blocks;
  return blocks.map((b) => (isTextBlock(b) && b.md && b.md.trim() && !/data-ff="/.test(b.md) ? { ...b, md: colorMarkdown(b.md, { ff }) } : b));
}

/**
 * The font of the text just above block `id`: the last font run in the nearest earlier text block that has any content.
 * Used when text is pasted into an empty block, so it carries on in the font the page is being written in.
 * Returns null when that text is in the page's default font.
 */
export function fontAboveBlock(blocks, id) {
  const i = indexOfId(blocks, id);
  for (let n = i - 1; n >= 0; n -= 1) {
    const b = blocks[n];
    if (!isTextBlock(b) || !b.md || !b.md.trim()) continue;
    const found = [...b.md.matchAll(/data-ff="([a-z]+(?:-[a-z]+)*)"/g)].map((m) => m[1]).filter((f) => f !== "default" && isFontId(f));
    return found.length ? found[found.length - 1] : null;
  }
  return null;
}

/** Multi-line paste: splices parsed Markdown blocks in at the caret. `font` is the active typing font id, if any. */
export function pasteBlocks(blocks, id, before, after, text, { font } = {}) {
  const i = indexOfId(blocks, id);
  const cur = blocks[i];
  if (!cur) return null;
  const mid = withTypingFont(blocksFromMarkdown(String(text).replace(/^(?:[^\S\n]*\n)+|\n\s*$/g, "")), font).filter((b, n, all) => !(b.type === "paragraph" && !b.md && n === all.length - 1 && all.length > 1));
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

/* ------------------------------------------------------------------ moving blocks */

/** A list item travels with the deeper items nested under it; every other block travels alone. Returns [start, end). */
export function blockSpan(blocks, index) {
  const b = blocks[index];
  if (!b) return [index, index];
  let end = index + 1;
  if (b.type === "li") while (end < blocks.length && blocks[end].type === "li" && blocks[end].depth > b.depth) end += 1;
  return [index, end];
}

/** Moves a block (with its nested list items) one place up (-1) or down (+1). Returns the new list, or null at an edge. */
export function moveBlock(blocks, id, dir) {
  const i = indexOfId(blocks, id);
  if (i < 0) return null;
  const [start, end] = blockSpan(blocks, i);
  if (dir < 0) {
    if (start === 0) return null;
    let p = start - 1;
    const b = blocks[i];
    if (b.type === "li") while (p > 0 && blocks[p].type === "li" && blocks[p].depth > b.depth) p -= 1;
    return ensureBlocks([...blocks.slice(0, p), ...blocks.slice(start, end), ...blocks.slice(p, start), ...blocks.slice(end)]);
  }
  if (end >= blocks.length) return null;
  const [, nextEnd] = blockSpan(blocks, end);
  return ensureBlocks([...blocks.slice(0, start), ...blocks.slice(end, nextEnd), ...blocks.slice(start, end), ...blocks.slice(nextEnd)]);
}

/** Drag-and-drop: moves `id` (and its nested items) before or after `targetId`. Null when it would not change anything. */
export function moveBlockTo(blocks, id, targetId, after) {
  const from = indexOfId(blocks, id);
  const to = indexOfId(blocks, targetId);
  if (from < 0 || to < 0 || id === targetId) return null;
  const [start, end] = blockSpan(blocks, from);
  if (to >= start && to < end) return null; // dropped onto itself or its own children
  const moving = blocks.slice(start, end);
  const rest = [...blocks.slice(0, start), ...blocks.slice(end)];
  const at = rest.findIndex((b) => b.id === targetId);
  let insertAt = after ? at + 1 : at;
  if (after && blocks[to].type === "li") { // dropping below a list item means below its nested items too
    while (insertAt < rest.length && rest[insertAt].type === "li" && rest[insertAt].depth > blocks[to].depth) insertAt += 1;
  }
  const list = [...rest.slice(0, insertAt), ...moving, ...rest.slice(insertAt)];
  const same = list.every((b, n) => b === blocks[n]);
  return same ? null : ensureBlocks(list);
}

/* ------------------------------------------------------------------ spreadsheet / HTML table paste */

/** Rows of cell text -> a table block. The first row becomes the header; ragged rows are padded. Null when it is not table-shaped. */
export function tableFromRows(rows) {
  const grid = (rows || []).map((r) => r.map((c) => String(c ?? "").replace(/\s*\n\s*/g, " ").trim()));
  const width = Math.max(0, ...grid.map((r) => r.length));
  if (grid.length < 1 || width < 2) return null;
  const pad = (r) => Array.from({ length: width }, (_, c) => r[c] ?? "");
  const [header, ...body] = grid.map(pad);
  return makeBlock("table", { header, rows: body.length ? body : [Array(width).fill("")] });
}

/** Parses tab-separated text (what Excel / Sheets put on the clipboard, with quoted cells). Null unless >= 2 columns on every line. */
export function parseTsv(text) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  if (!src.includes("\t")) return null;
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === "\t") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows.every((r) => r.length >= 2) ? rows : null;
}
export const tableFromTsv = (text) => { const rows = parseTsv(text); return rows ? tableFromRows(rows) : null; };

/** Inserts a table where a paste landed: replaces an empty paragraph, otherwise goes after the block. */
export function insertTableAt(blocks, id, table) {
  const i = indexOfId(blocks, id);
  const cur = blocks[i];
  const list = [...blocks];
  if (cur && cur.type === "paragraph" && !cur.md.trim()) list[i] = table;
  else list.splice(i < 0 ? list.length : i + 1, 0, table);
  return { blocks: ensureBlocks(list), focus: { key: `${table.id}:-1:0`, pos: "start" } };
}

/** Gives block `id` a link anchor (kept if it already has one). Returns `{ blocks, anchor }`. */
export function ensureBlockAnchor(blocks, id, makeId = makeAnchorId) {
  const block = blocks.find((b) => b.id === id);
  if (!block || block.type === "li") return { blocks, anchor: "" };
  if (block.anchor) return { blocks, anchor: block.anchor };
  const taken = new Set(blocks.map((b) => b.anchor).filter(Boolean));
  let anchor = makeId();
  while (taken.has(anchor)) anchor = makeId(Math.random());
  return { blocks: replaceBlock(blocks, id, { anchor }), anchor };
}

/**
 * Pure editing rules for the Markdown Text Box editor (no DOM): what Enter does,
 * what each toolbar button inserts, how blocks are re-split when the cursor leaves one.
 */
import { isFenceLine, splitSourceBlocks, splitTableRow } from "./markdownParse.js";

const BULLET = /^(\s*)([-*+])\s(?:\[([ xX])\]\s)?(.*)$/;
const ORDERED = /^(\s*)(\d{1,9})([.)])\s(.*)$/;
const QUOTE = /^(\s*>\s?)(.*)$/;

export const TOOLBAR_ACTIONS = Object.freeze([
  { id: "h1", label: "H1", title: "Heading 1", className: "is-strong" },
  { id: "h2", label: "H2", title: "Heading 2", className: "is-strong" },
  { id: "bold", label: "B", title: "Bold", className: "is-bold" },
  { id: "italic", label: "I", title: "Italic", className: "is-italic" },
  { id: "list", label: "List", title: "Bulleted list" },
  { id: "quote", label: "Quote", title: "Blockquote" },
  { id: "code", label: "</>", title: "Code block", className: "is-code" },
  { id: "table", label: "Table", title: "Table" },
  { id: "mermaid", label: "Mermaid", title: "Mermaid diagram", className: "is-mermaid" },
  { id: "link", label: "Link", title: "Link" },
]);

/** Second toolbar row (kept apart from TOOLBAR_ACTIONS, whose labels are pinned by tests). */
export const EXTRA_FORMAT_ACTIONS = Object.freeze([
  { id: "h3", label: "H3", title: "Heading 3", className: "is-strong" },
  { id: "strike", label: "S", title: "Strikethrough", className: "is-strike" },
  { id: "ol", label: "1.", title: "Numbered list" },
  { id: "task", label: "Task", title: "Checklist" },
  { id: "hr", label: "Rule", title: "Divider line" },
]);

/** Ctrl/Cmd + key -> toolbar action while typing in the box. */
export const FORMAT_SHORTCUTS = Object.freeze({ b: "bold", i: "italic", k: "link", "7": "ol", "8": "list" });

export const BLOCK_TEMPLATES = Object.freeze({
  ol: { text: "1. First\n2. Second" },
  task: { text: "- [ ] Task one\n- [ ] Task two" },
  hr: { text: "---" },
  list: { text: "- List item 1\n- List item 2" },
  quote: { text: "> Blockquote text" },
  code: { text: "```js\nconsole.log(\"hello\");\n```", select: [6, 29] },
  table: { text: "| Column 1 | Column 2 |\n| --- | --- |\n| Cell | Cell |" },
  mermaid: { text: "```mermaid\nflowchart TD\n  A[Start] --> B{Decision}\n  B -->|Yes| C[Done]\n  B -->|No| A\n```", select: null },
});

const lineBounds = (value, caret) => {
  const start = value.lastIndexOf("\n", caret - 1) + 1;
  const next = value.indexOf("\n", caret);
  return { start, end: next === -1 ? value.length : next };
};

/** True while a ``` fence in `value` has been opened but not yet closed. */
export function hasOpenFence(value) {
  return String(value).split("\n").filter(isFenceLine).length % 2 === 1;
}

/**
 * Toolbar button -> edit. Returns one of:
 *   { kind: "inline", value, selectionStart, selectionEnd }   edit inside the active block
 *   { kind: "block", text, select }                           a whole new block (filled in if the active one is empty)
 */
export function applyToolbarAction(actionId, { value = "", selectionStart = 0, selectionEnd = 0 } = {}) {
  if (actionId === "h1" || actionId === "h2" || actionId === "h3") {
    const prefix = actionId === "h1" ? "# " : actionId === "h2" ? "## " : "### ";
    const { start, end } = lineBounds(value, selectionStart);
    const line = value.slice(start, end);
    const existing = line.match(/^#{1,6}\s+/);
    const bare = existing ? line.slice(existing[0].length) : line;
    const next = existing && existing[0] === prefix ? bare : `${prefix}${bare}`;
    const delta = next.length - line.length;
    return { kind: "inline", value: value.slice(0, start) + next + value.slice(end), selectionStart: Math.max(start, selectionStart + delta), selectionEnd: Math.max(start, selectionEnd + delta) };
  }
  if (actionId === "bold" || actionId === "italic" || actionId === "strike") {
    const mark = actionId === "bold" ? "**" : actionId === "strike" ? "~~" : "*";
    const placeholder = actionId === "bold" ? "bold text" : actionId === "strike" ? "struck text" : "italic text";
    const selected = value.slice(selectionStart, selectionEnd);
    if (selected) {
      return { kind: "inline", value: `${value.slice(0, selectionStart)}${mark}${selected}${mark}${value.slice(selectionEnd)}`, selectionStart: selectionStart + mark.length, selectionEnd: selectionEnd + mark.length };
    }
    return { kind: "inline", value: `${value.slice(0, selectionStart)}${mark}${placeholder}${mark}${value.slice(selectionEnd)}`, selectionStart: selectionStart + mark.length, selectionEnd: selectionStart + mark.length + placeholder.length };
  }
  if (actionId === "link") {
    const selected = value.slice(selectionStart, selectionEnd);
    const label = selected || "Markdown Link";
    const url = "https://...";
    const text = `[${label}](${url})`;
    const urlStart = selectionStart + label.length + 3;
    return { kind: "inline", value: value.slice(0, selectionStart) + text + value.slice(selectionEnd), selectionStart: urlStart, selectionEnd: urlStart + url.length };
  }
  const template = BLOCK_TEMPLATES[actionId];
  if (template) return { kind: "block", text: template.text, select: template.select || null };
  return null;
}

/**
 * What Enter does at the caret.
 *   { type: "newline", text, caret }   insert text in place (keeps editing the same block)
 *   { type: "commit", value }          finish this block (value has any dangling empty marker removed) and open a new one
 *   { type: "split", before, after }   cut a one-line block in two at the caret
 */
export function getEnterAction({ value, selectionStart, selectionEnd, shiftKey = false }) {
  const text = String(value ?? "");
  if (shiftKey) return { type: "newline", text: "\n" };
  const atEnd = selectionStart === text.length && selectionEnd === text.length;
  const { start, end } = lineBounds(text, selectionStart);
  const line = text.slice(start, end);

  if (hasOpenFence(text)) return { type: "newline", text: "\n" };

  const dropLine = () => ({ type: "commit", value: text.slice(0, Math.max(0, start - 1)) });

  if (atEnd) {
    const bullet = line.match(BULLET);
    if (bullet) {
      if (!bullet[4].trim()) return dropLine();
      return { type: "newline", text: `\n${bullet[1]}${bullet[2]} ${bullet[3] !== undefined ? "[ ] " : ""}` };
    }
    const ordered = line.match(ORDERED);
    if (ordered) {
      if (!ordered[4].trim()) return dropLine();
      return { type: "newline", text: `\n${ordered[1]}${Number(ordered[2]) + 1}${ordered[3]} ` };
    }
    const quote = line.match(QUOTE);
    if (quote && text.trimStart().startsWith(">")) {
      if (!quote[2].trim()) return dropLine();
      return { type: "newline", text: "\n> " };
    }
    if (line.trimStart().startsWith("|")) {
      const rows = text.split("\n");
      if (!line.replace(/[|\s]/g, "")) return dropLine();
      if (rows.length === 1) {
        const columns = Math.max(1, splitTableRow(line).length);
        return { type: "newline", text: `\n|${" --- |".repeat(columns)}\n| ` };
      }
      return { type: "newline", text: "\n| " };
    }
    return { type: "commit", value: text };
  }

  if (!text.includes("\n") && selectionStart === selectionEnd) {
    return { type: "split", before: text.slice(0, selectionStart), after: text.slice(selectionStart) };
  }
  return { type: "newline", text: "\n" };
}

/**
 * The cursor leaves block `active` (for `target`, or for nowhere when null): re-split what was typed
 * (a pasted blank line makes several blocks), drop it if empty, and keep `target` pointing at the same block.
 * Always leaves at least one block.
 */
export function leaveBlock(blocks, active, target = null) {
  const list = Array.isArray(blocks) && blocks.length ? blocks : [""];
  const pieces = splitSourceBlocks(list[active] ?? "");
  const next = [...list.slice(0, active), ...pieces, ...list.slice(active + 1)];
  let targetIndex = null;
  if (target !== null && target !== undefined && target !== active) {
    targetIndex = target < active ? target : target + pieces.length - 1;
  }
  if (!next.length) return { blocks: [""], active: 0 };
  if (targetIndex !== null) return { blocks: next, active: Math.min(Math.max(0, targetIndex), next.length - 1) };
  return { blocks: next, active: null };
}

/** Blocks <-> stored source. Blocks are separated by a blank line so each re-parses to itself. */
export const joinBlocks = (blocks) => blocks.map((block) => String(block).replace(/\s+$/g, "")).filter((block) => block.trim()).join("\n\n");
export const sourceToBlocks = (source) => {
  const blocks = splitSourceBlocks(source);
  return blocks.length ? blocks : [""];
};

/** The live-typography class for the block being typed, from its first characters. */
export function liveBlockKind(value) {
  const first = String(value ?? "").split("\n")[0];
  const heading = first.match(/^(#{1,6})\s/);
  if (heading) return `h${heading[1].length}`;
  if (/^\s{0,3}(`{3,}|~{3,})/.test(first)) return "code";
  if (/^\s{0,3}>\s?/.test(first)) return "quote";
  return "plain";
}

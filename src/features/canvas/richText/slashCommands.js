// "/" command menu for text nodes. Pure: detection, filtering and the edit each command makes.
// The editor owns the popover and the keyboard (↑/↓ Enter Esc); this module only answers
//   detectSlash()          is the caret inside a "/query" token, and where does it start?
//   filterSlashCommands()  which commands match the query?
//   applySlashCommand()    the new text + per-char attrs + caret after running a command.

import { CHECKBOX_MARK, applyEdits, attrs, lineBounds, setBlock } from "./charModel.js";
import { LIST_PREFIX_RE } from "../markdownListShortcuts.js";

export const DIVIDER_TEXT = "────────────";
export const DIVIDER_COLOR = "#64748b";

export const SLASH_COMMANDS = Object.freeze([
  { id: "code", label: "Code block", hint: "/code", description: "Multi-line monospaced block", keywords: ["code", "block", "snippet", "pre"] },
  { id: "callout", label: "Callout", hint: "/callout", description: "Emerald left-accented note", keywords: ["callout", "note", "tip", "info"] },
  { id: "checklist", label: "Checklist", hint: "/checklist", description: "Clickable to-do items", keywords: ["checklist", "todo", "task", "check"] },
  { id: "divider", label: "Divider", hint: "/divider", description: "Horizontal rule", keywords: ["divider", "rule", "line", "hr", "separator"] },
  { id: "timestamp", label: "Timestamp", hint: "/timestamp", description: "Insert the current date and time", keywords: ["timestamp", "date", "time", "now"] },
]);

/** "/ch" right before the caret, at line start or after whitespace -> { start, query }; otherwise null. */
export function detectSlash(text, caret) {
  if (typeof text !== "string" || !Number.isInteger(caret)) return null;
  const { start: lineStart } = lineBounds(text, caret);
  const before = text.slice(lineStart, caret);
  const match = before.match(/(^|\s)\/([a-z]*)$/i);
  if (!match) return null;
  return { start: caret - match[2].length - 1, query: match[2].toLowerCase() };
}

export function filterSlashCommands(query = "") {
  const q = String(query).toLowerCase();
  if (!q) return SLASH_COMMANDS.slice();
  const starts = [];
  const contains = [];
  for (const command of SLASH_COMMANDS) {
    if (command.id.startsWith(q) || command.keywords.some((word) => word.startsWith(q))) starts.push(command);
    else if (command.keywords.some((word) => word.includes(q))) contains.push(command);
  }
  return [...starts, ...contains];
}

const pad = (n) => String(n).padStart(2, "0");
export const formatTimestamp = (date = new Date()) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;

/**
 * Run a command. `start`..`end` is the "/query" token being replaced.
 * @returns {{ text, chars, caret, fontFamily?: string }}  fontFamily: a hint ("mono") the caller may apply to an otherwise empty node
 */
export function applySlashCommand(id, { text, chars, start, end, now = new Date() }) {
  const removed = applyEdits(text, chars, [{ start, end, text: "" }]);
  const line = lineBounds(removed.text, start);
  const lineText = removed.text.slice(line.start, line.end);
  const lineEmpty = lineText.trim() === "";

  if (id === "timestamp") {
    const stamp = formatTimestamp(now);
    const out = applyEdits(text, chars, [{ start, end, text: stamp }]);
    return { text: out.text, chars: out.chars, caret: start + stamp.length };
  }

  if (id === "checklist") {
    // Convert the line: drop an existing bullet/number, then put the checkbox first.
    const prefix = lineText.match(LIST_PREFIX_RE)?.[0] ?? "";
    const indent = lineText.match(/^\s*/)[0];
    const out = applyEdits(removed.text, removed.chars, [{ start: line.start, end: line.start + prefix.length, text: `${indent}${CHECKBOX_MARK} ` }]);
    const body = line.start + indent.length + 2;
    return { text: out.text, chars: out.chars, caret: lineEmpty ? body : Math.max(body, Math.min(out.text.length, start + (body - line.start - prefix.length))) };
  }

  if (id === "divider") {
    const dividerAttrs = { block: "divider", color: DIVIDER_COLOR };
    if (lineEmpty) {
      const at = line.start;
      const out = applyEdits(removed.text, removed.chars, [{ start: at, end: line.end, text: `${DIVIDER_TEXT}\n`, attrs: dividerAttrs }]);
      return { text: out.text, chars: out.chars, caret: at + DIVIDER_TEXT.length + 1 };
    }
    const out = applyEdits(removed.text, removed.chars, [{ start: line.end, end: line.end, text: `\n${DIVIDER_TEXT}\n`, attrs: dividerAttrs }]);
    return { text: out.text, chars: out.chars, caret: line.end + DIVIDER_TEXT.length + 2 };
  }

  if (id === "code" || id === "callout") {
    let { text: nextText, chars: nextChars } = removed;
    let caret = start;
    if (lineEmpty && nextText[line.end] !== "\n") {
      // An empty line holds no characters to carry the block, so give it its newline.
      const out = applyEdits(nextText, nextChars, [{ start: line.start, end: line.end, text: "\n" }]);
      nextText = out.text; nextChars = out.chars; caret = line.start;
    } else if (lineEmpty) caret = line.start;
    nextChars = setBlock(nextChars, nextText, line.start, line.start, id);
    // A code block on an otherwise empty node also wants a monospaced face.
    const alone = nextText.replace(/\n/g, "").trim() === "";
    return { text: nextText, chars: nextChars, caret, ...(id === "code" && alone ? { fontFamily: "mono" } : {}) };
  }
  return { text: removed.text, chars: removed.chars, caret: start };
}

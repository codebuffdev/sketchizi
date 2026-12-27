// Editing the text of a card. It is stored as plain lines, where "- [ ] milk" is an item to tick off; nobody has to type
// that. Every function takes the text and returns the new text with the place of the caret: { body, focus: { line, caret } }.
import { parseBody } from "./thinkingModel.js";

const CHECK_PREFIX = /^\s*(?:[-*]\s*)?\[( |x|X)?\]\s*/;
const BULLET_PREFIX = /^\s*[-*]\s+/;
const item = (text, checked = false) => `- [${checked ? "x" : " "}] ${text}`;
const linesOf = (body) => String(body ?? "").split("\n");
const join = (lines, line, caret) => ({ body: lines.join("\n"), focus: { line, caret } });

/** What the editor shows: each item on its own, and the lines between them as one piece of text. */
export function bodyBlocks(body) {
  const blocks = [];
  for (const line of parseBody(body)) {
    const last = blocks[blocks.length - 1];
    if (line.kind === "check") blocks.push({ kind: "check", line: line.index, text: line.text, checked: line.checked });
    else if (last?.kind === "text") last.lines.push(linesOf(body)[line.index]);
    else blocks.push({ kind: "text", line: line.index, lines: [linesOf(body)[line.index]] });
  }
  return blocks;
}

export const hasChecklist = (body) => parseBody(body).some((line) => line.kind === "check");

/** Typing in an item. Pasting several lines makes an item of each. */
export function writeItem(body, line, value, caret = value.length) {
  const lines = linesOf(body);
  const { checked = false } = parseBody(lines[line])[0];
  const [first, ...more] = value.split(/\r?\n/);
  if (!more.length) {
    const text = first.replace(/^\s+/, "");
    lines[line] = item(text, checked);
    return join(lines, line, Math.max(0, caret - (first.length - text.length)));
  }
  const items = [first, ...more].map((text) => text.replace(CHECK_PREFIX, "").replace(BULLET_PREFIX, "").trim()).filter(Boolean);
  if (!items.length) return join(lines, line, 0);
  lines.splice(line, 1, ...items.map((text, at) => item(text, at === 0 && checked)));
  const end = line + items.length - 1;
  return join(lines, end, items[items.length - 1].length);
}

/** Enter: the next item. On an empty one, the list is finished and plain text goes on. */
export function splitItem(body, line, caret) {
  const lines = linesOf(body);
  const { text, checked } = parseBody(lines[line])[0];
  if (!text.trim()) { lines[line] = ""; return join(lines, line, 0); }
  lines.splice(line, 1, item(text.slice(0, caret).trimEnd(), checked), item(text.slice(caret).trimStart()));
  return join(lines, line + 1, 0);
}

/** Backspace at the start of an item: an empty one goes away, another joins the item above, the first becomes plain text. */
export function mergeItem(body, line) {
  const lines = linesOf(body);
  const { text } = parseBody(lines[line])[0];
  const above = line > 0 ? parseBody(lines[line - 1])[0] : null;
  if (above?.kind === "check") {
    lines.splice(line - 1, 2, item(above.text + text, above.checked));
    return join(lines, line - 1, above.text.length);
  }
  if (!text && above) { lines.splice(line, 1); return join(lines, line - 1, lines[line - 1].length); }
  lines[line] = text;
  return join(lines, line, 0);
}

/** Typing in the text from line `start` on. "[] " at the start of a line makes it an item. */
export function writeText(body, start, count, value, caret) {
  const lines = linesOf(body);
  const typed = value.split("\n");
  const before = value.slice(0, caret).split("\n");
  let line = before.length - 1;
  let at = before[line].length;
  typed.forEach((text, index) => {
    const prefix = text.match(/^\s*(?:[-*]\s*)?\[( |x|X)?\]\s/) || text.match(/^\s*[-*]\s*\[( |x|X)\]$/);
    if (!prefix) return;
    typed[index] = item(text.slice(prefix[0].length), Boolean(prefix[1]?.trim()));
    if (index === line) at = Math.max(0, at - prefix[0].length);
  });
  lines.splice(start, count, ...typed);
  return join(lines, start + line, at);
}

/** The Checklist button: the lines become items, or an empty first one. A card that has a list gets one more item. */
export function startChecklist(body) {
  const lines = linesOf(body);
  if (!hasChecklist(body)) {
    const items = lines.map((text) => text.replace(BULLET_PREFIX, "").trim()).filter(Boolean);
    if (!items.length) items.push("");
    return join(items.map((text) => item(text)), items.length - 1, items[items.length - 1].length);
  }
  const last = parseBody(body).findLast((line) => line.kind === "check");
  if (!last.text.trim()) return join(lines, last.index, 0);
  lines.splice(last.index + 1, 0, item(""));
  return join(lines, last.index + 1, 0);
}

/** After editing: items nobody filled in are dropped. */
export const withoutEmptyItems = (body) => {
  const parsed = parseBody(body);
  if (!parsed.some((line) => line.kind === "check" && !line.text.trim())) return body;
  const lines = linesOf(body);
  return parsed.filter((line) => line.kind !== "check" || line.text.trim()).map((line) => lines[line.index]).join("\n");
};

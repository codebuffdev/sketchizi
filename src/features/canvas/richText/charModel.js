// Per-character formatting model for free text nodes.
//
//   element.customData.richRuns = [{ text: "Ship ", }, { text: "it", bold: true, color: "#10b981" }, ...]
//
// Runs index the element's *originalText* (what the editor shows) and are only a compact on-disk
// encoding. In memory every operation works on a `chars` array: one attrs object per UTF-16 unit of
// the text. That keeps typing, deleting, pasting, toggling and the markdown conversions down to a few
// small, pure functions that never have to split or merge runs by hand.
//
// Attributes
//   color   hex string; a run without color uses the element's base strokeColor
//   bold    faux-bold (stroke thickening), so glyph advance widths never change
//   strike  strikethrough
//   code    inline code pill
//   done    set on a checklist marker ("☐") when the item is ticked
//   block   line level: "code" | "callout" | "divider" (set on every char of the line, newline included)
//
// Node level styling that is NOT per character (badge fill) lives next to the runs:
//   element.customData.badge = { color: "#34d399" }
//
// This module is pure (no DOM, no Excalidraw) so it is unit tested with node:test.

export const RICH_KEY = "richRuns";
export const BADGE_KEY = "badge";
export const FLAG_ATTRS = Object.freeze(["bold", "strike", "code", "done"]);
export const BLOCK_KINDS = Object.freeze(["code", "callout", "divider"]);
export const CHECKBOX_MARK = "☐";
export const CHECKBOX_DONE_MARK = "☑";

export const EMPTY = Object.freeze({});

/* ------------------------------------------------------------------ colors */

export function normalizeColor(value) {
  const color = String(value ?? "").trim().toLowerCase();
  if (!color) return "";
  if (/^#[0-9a-f]{3}$/.test(color)) return `#${[...color.slice(1)].map((c) => c + c).join("")}`;
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color)) return color;
  const rgb = color.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*[\d.]+\s*)?\)$/);
  if (rgb) return `#${rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
  return "";
}

export function hexToRgb(value) {
  const hex = normalizeColor(value);
  if (!hex) return null;
  return { r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) };
}

export const rgba = (value, alpha) => {
  const rgb = hexToRgb(value);
  return rgb ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})` : `rgba(100, 116, 139, ${alpha})`;
};

/* ------------------------------------------------------------------ attrs */

const interned = new Map();
// Canonical, frozen, shared attrs objects: equality checks become `===` and 10k chars cost almost nothing.
export function attrs(input) {
  if (!input) return EMPTY;
  const out = {};
  const color = normalizeColor(input.color);
  if (color) out.color = color;
  for (const flag of FLAG_ATTRS) if (input[flag]) out[flag] = true;
  if (BLOCK_KINDS.includes(input.block)) out.block = input.block;
  const keys = Object.keys(out);
  if (!keys.length) return EMPTY;
  const id = `${out.color || ""}|${out.bold ? 1 : 0}${out.strike ? 1 : 0}${out.code ? 1 : 0}${out.done ? 1 : 0}|${out.block || ""}`;
  let shared = interned.get(id);
  if (!shared) { shared = Object.freeze(out); interned.set(id, shared); }
  return shared;
}

export const hasAttrs = (a) => a !== EMPTY && a && Object.keys(a).length > 0;
const withAttr = (a, patch) => attrs({ ...a, ...patch });

/* ------------------------------------------------------------------ text + element access */

export const textOf = (element) =>
  (typeof element?.originalText === "string" ? element.originalText : String(element?.text ?? ""));

export const baseColorOf = (element) => normalizeColor(element?.strokeColor) || "#1e1e1e";

export function getRichRuns(element) {
  const runs = element?.customData?.[RICH_KEY];
  return Array.isArray(runs) ? runs : [];
}

export function getBadge(element) {
  const badge = element?.customData?.[BADGE_KEY];
  const color = normalizeColor(badge?.color);
  return color ? { color } : null;
}

export const hasRichFormatting = (element) =>
  element?.type === "text" && !element.isDeleted && (getRichRuns(element).length > 0 || Boolean(getBadge(element)));

/** chars from stored runs, or null when the runs no longer cover `length` characters (stale). */
export function runsToChars(runs, length) {
  const chars = [];
  for (const run of runs || []) {
    if (!run || typeof run.text !== "string") return null;
    const a = attrs(run);
    for (let i = 0; i < run.text.length; i++) chars.push(a);
  }
  return chars.length === length ? chars : null;
}

export function blankChars(length) {
  return new Array(length).fill(EMPTY);
}

/** chars for an element's current text; falls back to unformatted when runs are missing or stale. */
export function charsFor(element, text = textOf(element)) {
  return runsToChars(getRichRuns(element), text.length) || blankChars(text.length);
}

/** Compact runs. `color` equal to the base color is dropped so recoloring back to base leaves no trace. */
export function charsToRuns(text, chars, baseColor = "#1e1e1e") {
  const base = normalizeColor(baseColor);
  const runs = [];
  let last = null;
  for (let i = 0; i < text.length; i++) {
    let a = chars[i] || EMPTY;
    if (a.color && a.color === base) a = withAttr(a, { color: "" });
    if (last && last.a === a) { last.run.text += text[i]; continue; }
    const run = { text: text[i], ...a };
    runs.push(run);
    last = { a, run };
  }
  return runs;
}

const isPlain = (runs) => runs.length === 0 || (runs.length === 1 && Object.keys(runs[0]).length === 1);

function withCustomData(element, patch) {
  const next = { ...(element.customData || {}) };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null) delete next[key];
    else next[key] = value;
  }
  return Object.keys(next).length ? next : undefined;
}

/** element copy whose runs are `chars` (plain / fully unformatted text removes the key). */
export function elementWithChars(element, chars, text = textOf(element)) {
  const runs = charsToRuns(text, chars, baseColorOf(element));
  const customData = withCustomData(element, { [RICH_KEY]: isPlain(runs) ? null : runs });
  return { ...element, customData };
}

export function elementWithBadge(element, color) {
  const normalized = normalizeColor(color);
  const customData = withCustomData(element, { [BADGE_KEY]: normalized ? { color: normalized } : null });
  return { ...element, customData };
}

/* ------------------------------------------------------------------ lines */

export function lineBounds(text, offset) {
  const caret = Math.max(0, Math.min(text.length, offset));
  // lastIndexOf with a negative index searches from 0, so caret 0 must be special-cased.
  const start = caret === 0 ? 0 : text.lastIndexOf("\n", caret - 1) + 1;
  const nl = text.indexOf("\n", caret);
  return { start, end: nl === -1 ? text.length : nl, nextStart: nl === -1 ? text.length : nl + 1 };
}

export function splitLines(text) {
  const lines = [];
  let start = 0;
  for (;;) {
    const nl = text.indexOf("\n", start);
    if (nl === -1) { lines.push({ index: lines.length, start, end: text.length }); break; }
    lines.push({ index: lines.length, start, end: nl });
    start = nl + 1;
  }
  return lines;
}

/* ------------------------------------------------------------------ range operations */

const clampRange = (length, start, end) => {
  const a = Math.max(0, Math.min(length, Math.min(start, end)));
  const b = Math.max(0, Math.min(length, Math.max(start, end)));
  return [a, b];
};

export function mapRange(chars, start, end, fn) {
  const [from, to] = clampRange(chars.length, start, end);
  const next = chars.slice();
  for (let i = from; i < to; i++) next[i] = fn(chars[i], i);
  return next;
}

export function flagState(chars, start, end, flag) {
  const [from, to] = clampRange(chars.length, start, end);
  if (from === to) {
    const probe = from > 0 ? chars[from - 1] : chars[0];
    return probe?.[flag] ? "all" : "none";
  }
  let on = 0;
  for (let i = from; i < to; i++) if (chars[i]?.[flag]) on++;
  return on === 0 ? "none" : on === to - from ? "all" : "mixed";
}

/** Toggle a flag over a range: anything but fully-on turns it on, fully-on turns it off. */
export function toggleFlag(chars, start, end, flag) {
  const on = flagState(chars, start, end, flag) !== "all";
  return { chars: mapRange(chars, start, end, (a) => withAttr(a, { [flag]: on })), on };
}

export function setFlag(chars, start, end, flag, on) {
  return mapRange(chars, start, end, (a) => withAttr(a, { [flag]: Boolean(on) }));
}

/** Color of a caret / range: a hex string, null when mixed. Chars without an explicit color report the base color. */
export function colorState(chars, start, end, baseColor) {
  const base = normalizeColor(baseColor) || "#1e1e1e";
  const [from, to] = clampRange(chars.length, start, end);
  if (from === to) return (from > 0 ? chars[from - 1]?.color : chars[0]?.color) || base;
  const seen = new Set();
  for (let i = from; i < to; i++) seen.add(chars[i]?.color || base);
  return seen.size === 1 ? [...seen][0] : null;
}

export function setColor(chars, start, end, color) {
  const value = normalizeColor(color);
  return mapRange(chars, start, end, (a) => withAttr(a, { color: value }));
}

/** Remove inline formatting (color, bold, strike, code). Line blocks and ticked checkboxes are kept. */
export function clearInline(chars, start, end) {
  return mapRange(chars, start, end, (a) => withAttr(a, { color: "", bold: false, strike: false, code: false }));
}

export function setBlock(chars, text, start, end, kind) {
  const [from, to] = clampRange(text.length, start, end);
  const first = lineBounds(text, from);
  const last = lineBounds(text, Math.max(from, to - (to > from && text[to - 1] === "\n" ? 1 : 0)));
  const value = BLOCK_KINDS.includes(kind) ? kind : "";
  return mapRange(chars, first.start, Math.min(text.length, last.nextStart), (a) => withAttr(a, { block: value }));
}

/* ------------------------------------------------------------------ edits */

/**
 * Apply non-overlapping edits `{ start, end, text, attrs? }` (offsets into the OLD text) and keep the
 * attrs of every untouched character. Inserted characters get `edit.attrs` (default: unformatted).
 */
export function applyEdits(text, chars, edits) {
  const sorted = edits.slice().sort((a, b) => a.start - b.start);
  let nextText = "";
  const nextChars = [];
  let pos = 0;
  for (const edit of sorted) {
    const start = Math.max(pos, Math.min(text.length, edit.start));
    const end = Math.max(start, Math.min(text.length, edit.end));
    nextText += text.slice(pos, start);
    for (let i = pos; i < start; i++) nextChars.push(chars[i] || EMPTY);
    const inserted = String(edit.text ?? "");
    nextText += inserted;
    const a = attrs(edit.attrs);
    for (let i = 0; i < inserted.length; i++) nextChars.push(a);
    pos = end;
  }
  nextText += text.slice(pos);
  for (let i = pos; i < text.length; i++) nextChars.push(chars[i] || EMPTY);
  return { text: nextText, chars: nextChars };
}

/**
 * What a character typed at an insertion point looks like.
 *   color, bold, strike  continue from the character before
 *   code                 continues only inside a code span (not past its right edge)
 *   done                 never continues
 *   block                is the block of the line being typed on; a new line made with Enter continues the block
 * `pending` (explicit typing marks: Cmd+B with a caret, or "exit the style" after a markdown conversion) wins over all of that.
 */
export function inheritAttrs({ prev, next, prevChar, nextChar }, pending = null) {
  const p = prev || EMPTY;
  const n = next || EMPTY;
  const out = {};
  if (p.color) out.color = p.color;
  if (p.bold) out.bold = true;
  if (p.strike) out.strike = true;
  if (p.code && n.code) out.code = true;
  const lineStart = prevChar === undefined || prevChar === "\n";
  if (!lineStart) { if (p.block) out.block = p.block; }
  else if (nextChar !== undefined && nextChar !== "\n") { if (n.block) out.block = n.block; }
  else if (nextChar === "\n" && n.block) out.block = n.block;
  else if (p.block) out.block = p.block;
  if (pending) {
    for (const key of ["bold", "strike", "code"]) if (key in pending) out[key] = Boolean(pending[key]);
    if ("color" in pending) out.color = pending.color || "";
  }
  return attrs(out);
}

/**
 * New chars after the text changed from `oldText` to `newText` by a normal edit (typing, paste, delete).
 * `caret` (offset in newText after the edit) disambiguates repeated characters. Without it the changed
 * region is found by trimming the common prefix and suffix.
 */
export function rebaseChars(oldText, oldChars, newText, { caret = null, pending = null } = {}) {
  if (oldText === newText) return oldChars.slice();
  let suffix = -1;
  if (Number.isInteger(caret) && caret >= 0 && caret <= newText.length) {
    const tail = newText.length - caret;
    if (tail <= oldText.length && oldText.endsWith(newText.slice(caret)) ) suffix = tail;
  }
  if (suffix < 0) {
    const limit = Math.min(oldText.length, newText.length);
    let prefixGreedy = 0;
    while (prefixGreedy < limit && oldText[prefixGreedy] === newText[prefixGreedy]) prefixGreedy++;
    suffix = 0;
    while (suffix < limit - prefixGreedy && oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix++;
  }
  let prefix = 0;
  const maxPrefix = Math.min(oldText.length - suffix, newText.length - suffix);
  while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix++;
  const removedEnd = oldText.length - suffix;
  const inserted = newText.slice(prefix, newText.length - suffix);
  const head = oldChars.slice(0, prefix);
  const tail = oldChars.slice(removedEnd);
  if (!inserted) return [...head, ...tail];
  const a = inheritAttrs({
    prev: oldChars[prefix - 1], next: oldChars[removedEnd],
    prevChar: prefix > 0 ? oldText[prefix - 1] : undefined,
    nextChar: removedEnd < oldText.length ? oldText[removedEnd] : undefined,
  }, pending);
  return [...head, ...new Array(inserted.length).fill(a), ...tail];
}

/* ------------------------------------------------------------------ checklist markers */

const CHECKBOX_LINE = /^(\s*)(☐|☑) /;

/** Checkbox items in a text: [{ line, markerStart, done }]. A "☑" typed or pasted counts as ticked. */
export function checklistItems(text, chars) {
  const items = [];
  for (const line of splitLines(text)) {
    const match = text.slice(line.start, line.end).match(CHECKBOX_LINE);
    if (!match) continue;
    const markerStart = line.start + match[1].length;
    items.push({
      line: line.index, markerStart, lineStart: line.start, lineEnd: line.end,
      done: match[2] === CHECKBOX_DONE_MARK || Boolean(chars?.[markerStart]?.done),
    });
  }
  return items;
}

/** Tick / untick the checklist item on `lineIndex`. Returns new { text, chars } (a typed "☑" is normalized to "☐" + done). */
export function toggleChecklistItem(text, chars, lineIndex) {
  const item = checklistItems(text, chars).find((candidate) => candidate.line === lineIndex);
  if (!item) return null;
  const done = !item.done;
  let nextText = text;
  if (text[item.markerStart] !== CHECKBOX_MARK) nextText = text.slice(0, item.markerStart) + CHECKBOX_MARK + text.slice(item.markerStart + 1);
  const nextChars = chars.slice();
  nextChars[item.markerStart] = withAttr(chars[item.markerStart], { done });
  return { text: nextText, chars: nextChars, done };
}

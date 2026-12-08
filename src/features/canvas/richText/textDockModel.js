// Pure model behind the contextual text dock: typography presets, font mapping, line heights,
// list types and the badge fill. Nothing here touches the DOM or Excalidraw.

import { applyTextFormat } from "../textFormatting.js";
import { LIST_PREFIX_RE } from "../markdownListShortcuts.js";
import {
  CHECKBOX_MARK, applyEdits, charsFor, elementWithBadge, elementWithChars, lineBounds, normalizeColor, splitLines, textOf,
} from "./charModel.js";

/* Excalidraw font ids. 21 (JetBrains Mono) is a host font registered on the shared FONT_FAMILY enum (hostFonts.js),
   4 is Kalam (also host-provided); the rest are Excalidraw's own faces. "Handwritten" is Virgil, the classic hand face. */
export const FONT_IDS = Object.freeze({ kalam: 4, excalifont: 5, comicShanns: 8, mono: 21, handwritten: 1 });
export const DOCK_FONTS = Object.freeze([
  { id: "kalam", fontFamily: 4, label: "Kalam", css: '"Kalam", cursive' },
  { id: "excalifont", fontFamily: 5, label: "Excalifont", css: '"Excalifont", "Virgil", cursive' },
  { id: "comic-shanns", fontFamily: 8, label: "Comic Shanns", css: '"Comic Shanns", "Comic Sans MS", cursive' },
  { id: "mono", fontFamily: 21, label: "JetBrains Mono", css: '"JetBrains Mono", ui-monospace, monospace' },
  { id: "handwritten", fontFamily: 1, label: "Handwritten", css: '"Virgil", "Excalifont", cursive' },
]);

export const TYPOGRAPHY_PRESETS = Object.freeze([
  { id: "title", label: "Title", fontSize: 28, bold: true, heading: 1 },
  { id: "heading", label: "Heading", fontSize: 20, bold: true, heading: 2 },
  { id: "body", label: "Body", fontSize: 15, bold: false, heading: 0 },
  { id: "mono-note", label: "Mono Note", fontSize: 13, bold: false, heading: 0, fontFamily: FONT_IDS.mono },
]);

export const DOCK_LINE_HEIGHTS = Object.freeze([1.2, 1.5, 1.8]);
export const nearestDockLineHeight = (value) => {
  const target = Number.isFinite(Number(value)) ? Number(value) : 1.25;
  return DOCK_LINE_HEIGHTS.reduce((best, option) => (Math.abs(option - target) < Math.abs(best - target) ? option : best), DOCK_LINE_HEIGHTS[0]);
};

export const LIST_TYPES = Object.freeze([["none", "None"], ["bullets", "Bullets"], ["checklist", "Checklist"]]);

/** The preset matching an element's size (and weight), or null for custom sizes. */
export function activePreset(element) {
  const size = Math.round(Number(element?.fontSize) || 0);
  const bold = Number(element?.customData?.fontWeight) >= 600;
  const mono = element?.fontFamily === FONT_IDS.mono;
  return TYPOGRAPHY_PRESETS.find((p) => p.fontSize === size && p.bold === bold && (p.fontFamily ? mono : true)) || null;
}

export const dockFontOf = (element) => DOCK_FONTS.find((f) => f.fontFamily === element?.fontFamily) || null;

/* ------------------------------------------------------------------ typography */

/** One-click semantic preset: size, weight (node level) and, for Mono Note, the face. */
export function applyTypographyPreset(element, presetId, { measure } = {}) {
  const preset = TYPOGRAPHY_PRESETS.find((p) => p.id === presetId);
  if (!preset || element?.type !== "text") return element;
  const patch = { fontSize: preset.fontSize };
  if (preset.fontFamily) patch.fontFamily = preset.fontFamily;
  let next = applyTextFormat(element, patch, { measure });
  const data = { ...(next.customData || {}) };
  if (preset.bold) data.fontWeight = 700; else delete data.fontWeight;
  if (preset.heading) data.markdownHeading = preset.heading; else delete data.markdownHeading;
  next = { ...next, customData: Object.keys(data).length ? data : undefined };
  return next;
}

export function applyDockFont(element, fontId, { measure } = {}) {
  const font = DOCK_FONTS.find((f) => f.id === fontId);
  if (!font) return element;
  return applyTextFormat(element, { fontFamily: font.fontFamily }, { measure });
}

/* ------------------------------------------------------------------ badge */

export const BADGE_ALPHA = 0.16;
export const setBadgeFill = (element, color) => elementWithBadge(element, color);

/** Alt/Option+click on the active badge color turns the badge off, anything else sets it. */
export function toggleBadgeFill(element, color) {
  const current = element?.customData?.badge?.color;
  return normalizeColor(current) === normalizeColor(color) ? elementWithBadge(element, null) : elementWithBadge(element, color);
}

/* ------------------------------------------------------------------ list type */

const MARKERS = { bullets: "● ", checklist: `${CHECKBOX_MARK} ` };

/**
 * Change the list type of the lines touched by [start, end] (whole text when omitted).
 * Existing bullet / number / checkbox prefixes are replaced; every other character keeps its attrs.
 * Returns { text, chars, caretShift } or null when nothing changes.
 */
export function applyListTypeToText(text, chars, type, start = 0, end = text.length) {
  const marker = MARKERS[type] ?? "";
  const first = lineBounds(text, start).start;
  const lastLine = lineBounds(text, Math.max(start, end - (end > start && text[end - 1] === "\n" ? 1 : 0)));
  const edits = [];
  for (const line of splitLines(text)) {
    if (line.end < first || line.start > lastLine.end) continue;
    const content = text.slice(line.start, line.end);
    if (!content.trim() && !marker) continue;
    if (!content.trim() && line.start === line.end && marker && splitLines(text).length > 1 && line.start !== first) continue;
    const prefix = content.match(LIST_PREFIX_RE);
    const indent = prefix ? prefix[1] : content.match(/^\s*/)[0];
    const removeLen = prefix ? prefix[0].length : indent.length;
    const replacement = `${indent}${marker}`;
    if (content.slice(0, removeLen) === replacement) continue;
    edits.push({ start: line.start, end: line.start + removeLen, text: replacement });
  }
  if (!edits.length) return null;
  const out = applyEdits(text, chars, edits);
  return { text: out.text, chars: out.chars };
}

/** Element version of applyListTypeToText: text, originalText and runs stay in step. */
export function applyListType(element, type, { range = null, measure, wrap } = {}) {
  if (element?.type !== "text") return element;
  const text = textOf(element);
  const chars = charsFor(element, text);
  const result = range && range.start !== range.end
    ? applyListTypeToText(text, chars, type, range.start, range.end)
    : applyListTypeToText(text, chars, type);
  if (!result) return element;
  const shown = element.autoResize === false && typeof wrap === "function" ? wrap(result.text, element) : result.text;
  const grown = { ...element, text: shown, originalText: result.text };
  const sized = typeof measure === "function" && element.autoResize !== false && !element.containerId
    ? (() => { const m = measure({ text: shown, fontSize: element.fontSize, fontFamily: element.fontFamily, lineHeight: element.lineHeight }); return { ...grown, width: m.width, height: m.height }; })()
    : typeof measure === "function"
      ? { ...grown, height: shown.split("\n").length * (Number(element.fontSize) || 20) * (Number(element.lineHeight) || 1.25) }
      : grown;
  return elementWithChars(sized, result.chars, result.text);
}

/** "bullets" | "checklist" | "none" | "mixed" for the lines of a text. */
export function listTypeOf(text) {
  const kinds = new Set();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    kinds.add(/^\s*[☐☑] /.test(line) ? "checklist" : /^\s*[●•] /.test(line) ? "bullets" : "none");
  }
  return kinds.size === 1 ? [...kinds][0] : kinds.size === 0 ? "none" : "mixed";
}

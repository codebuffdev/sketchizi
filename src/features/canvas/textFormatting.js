// Element-level text formatting used by the text contextual dock: alignment, line spacing and
// "reset formatting". Everything here is pure (no DOM, no Excalidraw) so the rules stay unit-testable.
//
// Scope note: this only touches properties Excalidraw text elements natively own. Per-character styling
// (inline bold / italic / underline / highlight) is deliberately NOT modelled here: inline runs were removed
// from the app (see legacyTextRuns.js, which flattens them on load and on every scene change), and rich
// inline formatting lives in the Markdown text box.

import { DEFAULT_FONT_FAMILY_ID } from "./fontFamilyDefaults.js";

export const TEXT_ALIGN_VALUES = Object.freeze(["left", "center", "right"]);
export const TEXT_ALIGNMENTS = Object.freeze([
  ["left", "Align left"],
  ["center", "Align center"],
  ["right", "Align right"],
]);

/** Unitless multiplier, same convention as Excalidraw's `element.lineHeight`. */
export const DEFAULT_LINE_HEIGHT = 1.25;
export const MIN_LINE_HEIGHT = 0.8;
export const MAX_LINE_HEIGHT = 3;
export const LINE_SPACINGS = Object.freeze([
  [1, "Tight"],
  [1.25, "Normal"],
  [1.5, "Relaxed"],
  [2, "Loose"],
]);

export const MIN_FONT_SIZE = 8;
export const MAX_FONT_SIZE = 200;

/** What "Reset formatting" restores. Mirrors the text tool's factory preset (toolStylePresets.js). */
export const TEXT_FORMAT_DEFAULTS = Object.freeze({
  strokeColor: "#1e1e1e",
  opacity: 100,
  fontSize: 20,
  fontFamily: DEFAULT_FONT_FAMILY_ID,
  textAlign: "left",
  lineHeight: DEFAULT_LINE_HEIGHT,
});

const TEXT_FORMAT_KEYS = Object.freeze(Object.keys(TEXT_FORMAT_DEFAULTS));
const METRIC_KEYS = Object.freeze(["fontSize", "fontFamily", "lineHeight"]);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

export const normalizeTextAlign = (value) => (TEXT_ALIGN_VALUES.includes(value) ? value : "left");

/** The Line spacing option closest to an element's actual lineHeight (fonts ship with their own, e.g. 1.15). */
export function nearestLineSpacing(value) {
  const target = finite(value, DEFAULT_LINE_HEIGHT);
  let best = LINE_SPACINGS[0][0];
  for (const [option] of LINE_SPACINGS) {
    if (Math.abs(option - target) < Math.abs(best - target)) best = option;
  }
  return best;
}

function sanitize(key, value) {
  switch (key) {
    case "textAlign": return normalizeTextAlign(value);
    case "lineHeight": return clamp(finite(value, DEFAULT_LINE_HEIGHT), MIN_LINE_HEIGHT, MAX_LINE_HEIGHT);
    case "fontSize": return clamp(finite(value, TEXT_FORMAT_DEFAULTS.fontSize), MIN_FONT_SIZE, MAX_FONT_SIZE);
    case "opacity": return clamp(finite(value, 100), 0, 100);
    case "fontFamily": return Math.round(finite(value, DEFAULT_FONT_FAMILY_ID));
    default: return String(value);
  }
}

const lineCount = (element) => String(element?.text ?? "").split("\n").length;

/**
 * Apply a text-format patch ({ strokeColor, opacity, fontSize, fontFamily, textAlign, lineHeight }) to one
 * text element and keep its box in step.
 *
 *  - Non-text elements, empty patches and no-op patches return the SAME reference.
 *  - When fontSize / fontFamily / lineHeight change, the height is recomputed (lines * fontSize * lineHeight).
 *  - If `measure({ text, fontSize, fontFamily, lineHeight }) -> { width, height }` is supplied and the text
 *    auto-sizes (not container-bound, not fixed width), width comes from it too and x moves so the box stays
 *    anchored to its alignment edge (left edge, center or right edge).
 *  - Container-bound text keeps its width; its y moves to keep it vertically centred in the container.
 *    The container itself is grown by the container-fit logic, which watches lineHeight / fontSize.
 */
export function applyTextFormat(element, patch = {}, { measure } = {}) {
  if (!element || element.type !== "text") return element;
  const changes = {};
  for (const key of TEXT_FORMAT_KEYS) {
    if (!(key in patch) || patch[key] === undefined) continue;
    const value = sanitize(key, patch[key]);
    if (element[key] !== value) changes[key] = value;
  }
  if (!Object.keys(changes).length) return element;

  const next = { ...element, ...changes };
  if (!METRIC_KEYS.some((key) => key in changes)) return next;
  return refit(element, next, measure);
}

/**
 * Re-derive an element's box after its text or metrics changed. `element` is the box before the change and
 * `next` the element after it. See applyTextFormat for the rules.
 */
function refit(element, next, measure) {
  const lineHeight = Number(next.lineHeight) || DEFAULT_LINE_HEIGHT;
  const fontSize = Number(next.fontSize) || TEXT_FORMAT_DEFAULTS.fontSize;
  const bound = Boolean(next.containerId);
  const autoSized = next.autoResize !== false && !bound;
  const measured = autoSized && typeof measure === "function"
    ? measure({ text: String(next.text ?? ""), fontSize, fontFamily: next.fontFamily, lineHeight })
    : null;

  const oldWidth = Number(element.width) || 0;
  const oldHeight = Number(element.height) || 0;
  const lines = String(next.text ?? "").split("\n").length;
  const width = measured ? finite(measured.width, oldWidth) : oldWidth;
  const height = measured ? finite(measured.height, lines * fontSize * lineHeight) : lines * fontSize * lineHeight;

  const dw = oldWidth - width;
  const dh = oldHeight - height;
  const align = normalizeTextAlign(next.textAlign);
  const x = Number(element.x) + (align === "center" ? dw / 2 : align === "right" ? dw : 0);
  const y = Number(element.y) + (bound && element.verticalAlign !== "top" ? dh / 2 : 0);
  return { ...next, x, y, width, height };
}

/** Restore every text-format property to the text tool defaults. */
export const resetTextFormat = (element, options) => applyTextFormat(element, TEXT_FORMAT_DEFAULTS, options);

/** True when the element already matches the defaults, i.e. "Reset formatting" would do nothing. */
export function isTextFormatDefault(element) {
  if (!element || element.type !== "text") return true;
  return String(element.strokeColor || "").toLowerCase() === TEXT_FORMAT_DEFAULTS.strokeColor
    && finite(element.opacity, 100) === TEXT_FORMAT_DEFAULTS.opacity
    && finite(element.fontSize, TEXT_FORMAT_DEFAULTS.fontSize) === TEXT_FORMAT_DEFAULTS.fontSize
    && finite(element.fontFamily, DEFAULT_FONT_FAMILY_ID) === TEXT_FORMAT_DEFAULTS.fontFamily
    && normalizeTextAlign(element.textAlign) === TEXT_FORMAT_DEFAULTS.textAlign
    && finite(element.lineHeight, DEFAULT_LINE_HEIGHT) === TEXT_FORMAT_DEFAULTS.lineHeight;
}

/* ------------------------------------------------------------------ text case */

export const TEXT_CASES = Object.freeze([
  ["upper", "UPPERCASE"],
  ["lower", "lowercase"],
  ["title", "Title Case"],
]);

// Title Case capitalises a letter at the start or after whitespace, a hyphen, a slash or an opening
// bracket/quote. Apostrophes are not boundaries, so "don't" stays "Don't".
const TITLE_BOUNDARY = /(^|[\s\-\/([{"\u201c])(\p{L})/gu;

export function transformCase(value, mode) {
  const text = String(value ?? "");
  if (mode === "upper") return text.toUpperCase();
  if (mode === "lower") return text.toLowerCase();
  if (mode === "title") return text.toLowerCase().replace(TITLE_BOUNDARY, (_, lead, letter) => lead + letter.toUpperCase());
  return text;
}

/**
 * Change the case of a text element's content. `text` and `originalText` are transformed together so line
 * breaks (typed or wrapped) stay where they are. Auto-sized text is re-measured and stays anchored to its
 * alignment edge. Fixed-width text keeps its width and its current line breaks; Excalidraw re-wraps it the
 * next time it is edited or resized. Unknown modes and no-op transforms return the same reference.
 */
export function applyTextCase(element, mode, { measure } = {}) {
  if (!element || element.type !== "text" || !TEXT_CASES.some(([id]) => id === mode)) return element;
  const text = transformCase(element.text, mode);
  const originalText = transformCase(element.originalText ?? element.text, mode);
  if (text === element.text && originalText === (element.originalText ?? element.text)) return element;
  return refit(element, { ...element, text, originalText }, measure);
}

/* ------------------------------------------------------------------ wrap mode */

export const TEXT_WRAP_MODES = Object.freeze([
  ["auto", "Auto width"],
  ["fixed", "Fixed width"],
]);

/** Excalidraw's `autoResize` is true (or absent) for auto-width text. */
export const textWrapModeOf = (element) => (element?.autoResize === false ? "fixed" : "auto");

/** Container-bound text is sized by its container, so its wrap mode is not user-switchable. */
export const canChangeTextWrap = (element) => Boolean(element) && element.type === "text" && !element.containerId;

/**
 * "auto": the box hugs the text on one line per paragraph (unwrapped originalText, width re-measured).
 * "fixed": the box keeps its current width and wraps to it from now on (resize it to re-wrap).
 * Switching to the mode an element already has returns the same reference.
 */
export function applyTextWrap(element, mode, { measure } = {}) {
  if (!canChangeTextWrap(element) || !TEXT_WRAP_MODES.some(([id]) => id === mode)) return element;
  if (textWrapModeOf(element) === mode) return element;
  if (mode === "fixed") return { ...element, autoResize: false };
  const unwrapped = String(element.originalText ?? element.text ?? "");
  return refit(element, { ...element, autoResize: true, text: unwrapped, originalText: unwrapped }, measure);
}

/* ------------------------------------------------------------------ content edits (writing fixes) */

/**
 * Greedy word wrap, like Excalidraw's own for fixed-width text: explicit newlines are kept, each paragraph is
 * filled word by word until the next word would pass `maxWidth`. A word wider than the box stays on its own
 * line (Excalidraw breaks such words itself the next time the text is edited). `measureLine(text) -> width`.
 */
export function wrapToWidth(text, maxWidth, measureLine) {
  const limit = Number(maxWidth);
  if (!Number.isFinite(limit) || limit <= 0 || typeof measureLine !== "function") return String(text ?? "");
  return String(text ?? "").split("\n").map((paragraph) => {
    const words = paragraph.split(" ");
    const lines = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (!line || measureLine(candidate) <= limit) line = candidate;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
    return lines.join("\n");
  }).join("\n");
}

/**
 * Replace a text element's content (e.g. after applying writing fixes). `nextOriginal` is the unwrapped text.
 *  - Auto-width text stores it as is and is re-measured, anchored to its alignment edge.
 *  - Fixed-width text keeps its width and is re-wrapped to it, so nothing overflows.
 *  - Container-bound text is returned untouched: its wrapping belongs to the container logic.
 * No-op changes return the same reference.
 */
export function applyTextContent(element, nextOriginal, { measure } = {}) {
  if (!element || element.type !== "text" || element.containerId) return element;
  const original = String(nextOriginal ?? "");
  if (original === String(element.originalText ?? element.text ?? "")) return element;
  const autoSized = element.autoResize !== false;
  let text = original;
  if (!autoSized && typeof measure === "function") {
    const lineHeight = Number(element.lineHeight) || DEFAULT_LINE_HEIGHT;
    const fontSize = Number(element.fontSize) || TEXT_FORMAT_DEFAULTS.fontSize;
    text = wrapToWidth(original, element.width, (line) => finite(measure({ text: line, fontSize, fontFamily: element.fontFamily, lineHeight }).width, 0));
  }
  return refit(element, { ...element, text, originalText: original }, measure);
}

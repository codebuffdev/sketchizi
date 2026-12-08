// Line / segment layout for formatted text nodes. Pure: `measure(text) -> px width` is injected, so the
// same code serves the canvas painter, checkbox hit-testing and node tests.

import { BADGE_KEY, EMPTY, baseColorOf, charsFor, getBadge, getRichRuns, textOf } from "./charModel.js";

export const FONT_CSS = Object.freeze({
  1: "Virgil", 2: "Helvetica", 3: "Cascadia", 4: "Kalam", 5: "Excalifont", 6: "Nunito", 7: "Lilita One",
  8: "Comic Shanns", 9: "Liberation Sans", 20: "Inter", 21: "JetBrains Mono", 22: "Instrument Serif",
});

export function fontStringFor(element) {
  const family = FONT_CSS[element?.fontFamily] || FONT_CSS[5];
  return `${Number(element?.fontSize) || 20}px "${family}", sans-serif`;
}

export const lineHeightPxFor = (element) => (Number(element?.fontSize) || 20) * (Number(element?.lineHeight) || 1.25);
export const isNodeBold = (element) => Number(element?.customData?.fontWeight) >= 600;
const CHECK_LINE = /(^|\n)\s*[☐☑] /;

/** Does this element need anything painted on top of Excalidraw's own text? */
export function needsRichPaint(element) {
  if (!element || element.type !== "text" || element.isDeleted) return false;
  if (getRichRuns(element).length || getBadge(element) || isNodeBold(element)) return true;
  return CHECK_LINE.test(textOf(element));
}

/** Map each character of the wrapped text to its index in the original text (-1 for an inserted break). */
export function mapWrappedToOriginal(original, wrapped) {
  const map = new Array(wrapped.length);
  let j = 0;
  for (let i = 0; i < wrapped.length; i++) {
    const c = wrapped[i];
    if (j < original.length && c === original[j]) { map[i] = j; j++; continue; }
    if (c !== "\n") return null;
    map[i] = -1;
    while (original[j] === " ") j++;
  }
  return map;
}

/**
 * @returns {null | { lines, lineHeight, base, badge, nodeBold }}
 * line: { index, y, width, offsetX, block, segments: [{ text, x, width, attrs }], checkbox?: { x, width, done, offset } }
 */
export function layoutRich(element, measure) {
  const original = textOf(element);
  const wrapped = typeof element.text === "string" ? element.text : original;
  const map = mapWrappedToOriginal(original, wrapped);
  if (!map) return null;
  const chars = charsFor(element, original);
  const lineHeight = lineHeightPxFor(element);
  const align = element.textAlign || "left";
  const lines = [];
  let cursor = 0;
  wrapped.split("\n").forEach((lineText, index) => {
    const segments = [];
    for (let k = 0; k < lineText.length; k++) {
      const orig = map[cursor + k];
      const attrs = orig >= 0 ? chars[orig] || EMPTY : EMPTY;
      const last = segments[segments.length - 1];
      if (last && last.attrs === attrs) last.text += lineText[k];
      else segments.push({ text: lineText[k], attrs });
    }
    const firstOrig = lineText.length ? map[cursor] : -1;
    cursor += lineText.length + 1;
    let prefix = "";
    for (const segment of segments) {
      segment.x = prefix ? measure(prefix) : 0;
      prefix += segment.text;
      segment.width = measure(prefix) - segment.x;
    }
    const width = prefix ? measure(prefix) : 0;
    const offsetX = align === "center" ? (element.width - width) / 2 : align === "right" ? element.width - width : 0;
    const block = segments.find((s) => s.attrs.block)?.attrs.block || null;
    const line = { index, y: index * lineHeight, width, offsetX, block, segments };
    const m = lineText.match(/^(\s*)(☐|☑) /);
    if (m && firstOrig >= 0) {
      const markerOriginal = firstOrig + m[1].length;
      line.checkbox = {
        x: measure(m[1]), width: measure(m[1] + m[2]) - measure(m[1]),
        done: m[2] === "☑" || Boolean(chars[markerOriginal]?.done), offset: markerOriginal, originalLine: lineText.length ? textOf(element).slice(0, markerOriginal).split("\n").length - 1 : 0,
      };
    }
    lines.push(line);
  });
  return { lines, lineHeight, base: baseColorOf(element), badge: getBadge(element), nodeBold: isNodeBold(element), badgeKey: BADGE_KEY };
}

/** Which checkbox (if any) is at scene point (px, py)? Returns { elementId, originalLine } or null. */
export function hitCheckbox(element, measure, px, py, slop = 4) {
  const layout = layoutRich(element, measure);
  if (!layout) return null;
  const angle = Number(element.angle) || 0;
  let x = px, y = py;
  if (angle) {
    const cx = element.x + element.width / 2, cy = element.y + element.height / 2;
    const dx = px - cx, dy = py - cy, cos = Math.cos(-angle), sin = Math.sin(-angle);
    x = cx + dx * cos - dy * sin; y = cy + dx * sin + dy * cos;
  }
  const lx = x - element.x, ly = y - element.y;
  for (const line of layout.lines) {
    if (!line.checkbox) continue;
    const left = line.offsetX + line.checkbox.x - slop, right = line.offsetX + line.checkbox.x + line.checkbox.width + slop;
    if (lx >= left && lx <= right && ly >= line.y - slop && ly <= line.y + layout.lineHeight + slop) {
      return { elementId: element.id, originalLine: line.checkbox.originalLine };
    }
  }
  return null;
}

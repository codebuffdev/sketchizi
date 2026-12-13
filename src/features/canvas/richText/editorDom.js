// DOM helpers for the rich text editor surface (a contentEditable <div>).
//
// The editor's DOM is a flat list of text nodes and <br>s, optionally wrapped in
// <span data-sk-*> carrying a character's attrs. Offsets used everywhere else (textarea selection,
// element.originalText, chars) count one unit per text character and one per <br> ("\n"). A trailing <br>
// that is the last leaf is a layout placeholder (browsers need it to show a final empty line) and counts for nothing.

import { attrs, checklistItems, EMPTY } from "./charModel.js";

const isBr = (node) => node.nodeName === "BR";

export function* leaves(root) {
  for (const child of root.childNodes) {
    if (child.nodeType === 3) { if (child.nodeValue) yield child; }
    else if (isBr(child)) yield child;
    else if (child.nodeType === 1) yield* leaves(child);
  }
}
const leafLength = (leaf) => (isBr(leaf) ? 1 : leaf.nodeValue.length);

function significantLeaves(root) {
  const all = [...leaves(root)];
  if (all.length && isBr(all[all.length - 1])) all.pop();
  return all;
}

function attrsOfLeaf(leaf, root) {
  for (let node = leaf.parentNode; node && node !== root; node = node.parentNode) {
    if (node.dataset && ("skFlags" in node.dataset || "skColor" in node.dataset || "skBlock" in node.dataset)) {
      const flags = node.dataset.skFlags || "";
      return attrs({
        color: node.dataset.skColor, bold: flags.includes("b"), strike: flags.includes("s"), code: flags.includes("c"),
        done: flags.includes("d"), block: node.dataset.skBlock,
      });
    }
  }
  return EMPTY;
}

/** -> { text, chars } as currently drawn in the DOM. */
export function readModel(root) {
  let text = "";
  const chars = [];
  for (const leaf of significantLeaves(root)) {
    const piece = isBr(leaf) ? "\n" : leaf.nodeValue;
    const a = isBr(leaf) ? attrsOfBrParent(leaf, root) : attrsOfLeaf(leaf, root);
    text += piece;
    for (let i = 0; i < piece.length; i++) chars.push(a);
  }
  return { text, chars };
}
const attrsOfBrParent = (leaf, root) => attrsOfLeaf(leaf, root);

export const readText = (root) => readModel(root).text;

export const sameChars = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * Rebuild the DOM from a model. Newlines are <br>s at the root (never inside a span) so offsets stay trivial;
 * a newline that carries attrs still stores them on the model, it just has no span to live in.
 */
export function renderModel(root, text, chars, { darkFilter = "" } = {}) {
  const doc = root.ownerDocument;
  const fragment = doc.createDocumentFragment();
  const markers = new Set(checklistItems(text, chars).map((item) => item.markerStart));
  let i = 0;
  while (i < text.length) {
    if (text[i] === "\n") { fragment.appendChild(doc.createElement("br")); i++; continue; }
    const a = chars[i] || EMPTY;
    const isMarker = markers.has(i);
    let j = i + 1;
    if (!isMarker) while (j < text.length && text[j] !== "\n" && (chars[j] || EMPTY) === a && !markers.has(j)) j++;
    const piece = text.slice(i, j);
    const hasStyle = a !== EMPTY || isMarker;
    if (!hasStyle) fragment.appendChild(doc.createTextNode(piece));
    else {
      const span = doc.createElement("span");
      const flags = `${a.bold ? "b" : ""}${a.strike ? "s" : ""}${a.code ? "c" : ""}${a.done ? "d" : ""}`;
      if (flags) span.dataset.skFlags = flags;
      if (a.block) span.dataset.skBlock = a.block;
      if (a.color) {
        span.dataset.skColor = a.color;
        span.style.color = a.color;
        if (darkFilter) span.style.filter = darkFilter;
      }
      if (isMarker) span.dataset.skCheck = a.done || piece === "☑" ? "done" : "open";
      span.textContent = piece;
      fragment.appendChild(span);
    }
    i = j;
  }
  if (text.endsWith("\n")) fragment.appendChild(doc.createElement("br"));
  root.replaceChildren(fragment);
}

/* ------------------------------------------------------------------ offsets */

export function pointToOffset(root, node, offset) {
  const doc = root.ownerDocument;
  const point = doc.createRange();
  point.setStart(node, offset);
  point.collapse(true);
  let total = 0;
  for (const leaf of significantLeaves(root)) {
    if (leaf === node) return total + (isBr(leaf) ? (offset > 0 ? 1 : 0) : offset);
    const after = doc.createRange();
    after.setStartAfter(leaf);
    after.collapse(true);
    if (point.compareBoundaryPoints(Range.START_TO_START, after) >= 0) total += leafLength(leaf);
    else break;
  }
  return total;
}

export function offsetToPoint(root, target) {
  let pos = 0;
  for (const leaf of significantLeaves(root)) {
    if (isBr(leaf)) {
      if (target <= pos) return { node: leaf.parentNode, offset: [...leaf.parentNode.childNodes].indexOf(leaf) };
      pos += 1;
    } else {
      const length = leaf.nodeValue.length;
      if (target <= pos + length) return { node: leaf, offset: target - pos };
      pos += length;
    }
  }
  const last = root.lastChild;
  const placeholder = last && isBr(last) && [...leaves(root)].pop() === last;
  return { node: root, offset: root.childNodes.length - (placeholder ? 1 : 0) };
}

export function getOffsets(root) {
  const selection = root.ownerDocument.defaultView?.getSelection?.();
  if (!selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const a = pointToOffset(root, range.startContainer, range.startOffset);
  const b = pointToOffset(root, range.endContainer, range.endOffset);
  return { start: Math.min(a, b), end: Math.max(a, b) };
}

export function setOffsets(root, start, end = start) {
  const selection = root.ownerDocument.defaultView?.getSelection?.();
  if (!selection) return;
  const from = offsetToPoint(root, start);
  const to = start === end ? from : offsetToPoint(root, end);
  const range = root.ownerDocument.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Viewport rect of the caret (for popovers). Falls back to the editor box. */
export function caretRect(root) {
  const selection = root.ownerDocument.defaultView?.getSelection?.();
  if (selection?.rangeCount) {
    const range = selection.getRangeAt(0).cloneRange();
    range.collapse(false);
    const rects = range.getClientRects();
    const rect = rects[rects.length - 1] || range.getBoundingClientRect();
    if (rect && (rect.width || rect.height || rect.top || rect.left)) return rect;
  }
  return root.getBoundingClientRect();
}

// DOM side of Find & Replace: turns text matches inside one editable element into live Range objects.
import { findIndices } from "./findReplace.js";

export function textRangesIn(el, query, caseSensitive = false) {
  if (!el || !query) return [];
  const nodes = [];
  let text = "";
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) { nodes.push({ node: walker.currentNode, start: text.length }); text += walker.currentNode.data; }
  const locate = (offset, forEnd) => nodes.find((n) => (forEnd ? offset > n.start && offset <= n.start + n.node.data.length : offset >= n.start && offset < n.start + n.node.data.length));
  return findIndices(text, query, { caseSensitive }).map((at) => {
    const from = locate(at, false);
    const to = locate(at + query.length, true);
    if (!from || !to) return null;
    const range = document.createRange();
    range.setStart(from.node, at - from.start);
    range.setEnd(to.node, at + query.length - to.start);
    return range;
  }).filter(Boolean);
}

const supported = () => typeof window !== "undefined" && window.CSS?.highlights && typeof window.Highlight !== "undefined";
/** Paints all matches and the current one with the CSS Custom Highlight API (no DOM changes, so editing is untouched). */
export function paintMatches(ranges, current) {
  if (!supported()) return;
  window.CSS.highlights.set("mdt-find", new window.Highlight(...ranges));
  window.CSS.highlights.set("mdt-find-current", current ? new window.Highlight(current) : new window.Highlight());
}
export function clearMatches() {
  if (!supported()) return;
  window.CSS.highlights.delete("mdt-find");
  window.CSS.highlights.delete("mdt-find-current");
}

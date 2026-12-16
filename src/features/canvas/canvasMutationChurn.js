// Canvas churn: DOM mutations that happen on every frame of a drag, stroke, pan or zoom and can never contain a
// menu, dialog or popover. The SVG overlays (guides, connector handles, link pills) and Excalidraw's canvas
// wrapper account for nearly all mutations during an interaction.
//
// Two document-wide MutationObservers used to run expensive work on every one of them:
//  - useNativeSketchiziMenu: a cleanup that scans every node's text in the whole document;
//  - responsiveShell popover clamping: getComputedStyle + getBoundingClientRect (a forced layout) per popover.
// Both only care about HTML menus / popovers, so they skip batches made only of canvas churn.

const CANVAS_CHURN_SELECTOR = ".excalidraw__canvas-wrapper";

function isCanvasChurnNode(node) {
  if (!node) return true;
  const element = node.nodeType === 1 ? node : node.parentElement;
  if (!element) return true;
  // Menus, dialogs and popovers are HTML; nothing the cleanup touches lives inside an SVG drawing.
  if (typeof SVGElement !== "undefined" && element instanceof SVGElement) return true;
  if (element.namespaceURI === "http://www.w3.org/2000/svg") return true;
  return Boolean(element.closest?.(CANVAS_CHURN_SELECTOR));
}

/** True when at least one record is outside the canvas churn (so it could affect a menu or popover). */
export function hasNonCanvasMutation(records) {
  for (const record of records || []) {
    if (!isCanvasChurnNode(record.target)) return true;
  }
  return false;
}

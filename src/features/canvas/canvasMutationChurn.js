// Canvas churn: DOM mutations that happen on every frame of a drag, stroke, pan or zoom and can never contain a
// menu, dialog or popover. The SVG overlays (guides, connector handles, link pills) and Excalidraw's canvas
// wrapper account for nearly all mutations during an interaction.
//
// Two document-wide MutationObservers used to run expensive work on every one of them:
//  - useNativeSketchiziMenu: a cleanup that scans every node's text in the whole document;
//  - responsiveShell popover clamping: getComputedStyle + getBoundingClientRect (a forced layout) per popover.
// Both only care about HTML menus / popovers, so they skip batches made only of canvas churn.

// Overlay layers that follow the pointer during a gesture (alignment / spacing guides) mark themselves with
// data-canvas-churn: they never contain a menu, dialog or popover either.
const CANVAS_CHURN_SELECTOR = ".excalidraw__canvas-wrapper";
const CHURN_LAYER_SELECTOR = "[data-canvas-churn]";

function isCanvasChurnNode(node) {
  if (!node) return true;
  const element = node.nodeType === 1 ? node : node.parentElement;
  if (!element) return true;
  // Menus, dialogs and popovers are HTML; nothing the cleanup touches lives inside an SVG drawing.
  if (typeof SVGElement !== "undefined" && element instanceof SVGElement) return true;
  if (element.namespaceURI === "http://www.w3.org/2000/svg") return true;
  return Boolean(element.closest?.(CANVAS_CHURN_SELECTOR) || element.closest?.(CHURN_LAYER_SELECTOR));
}

function onlyChurnNodes(nodes) {
  if (!nodes) return true;
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    // Text nodes swapped inside a menu are real menu changes: only elements can be churn here.
    if (!node || node.nodeType !== 1 || !isCanvasChurnNode(node)) return false;
  }
  return true;
}

function isCanvasChurnRecord(record) {
  if (isCanvasChurnNode(record?.target)) return true;
  // A churn layer (or an SVG) added to / removed from an ordinary parent is still churn. Removed nodes are
  // detached, so judge them by themselves rather than by their (former) ancestors.
  return record?.type === "childList"
    && onlyChurnNodes(record.addedNodes)
    && onlyChurnNodes(record.removedNodes);
}

/** True when at least one record is outside the canvas churn (so it could affect a menu or popover). */
export function hasNonCanvasMutation(records) {
  for (const record of records || []) {
    if (!isCanvasChurnRecord(record)) return true;
  }
  return false;
}

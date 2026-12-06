/**
 * Screen-space placement for the floating toolbar below a spatial text element.
 * Pure maths: the caller supplies the viewport rectangle and the element's scene rectangle (or, when it
 * has a DOM node, its getBoundingClientRect()). Raw canvas coordinates are NEVER used as CSS coordinates.
 */
import { TOOLBAR_EDGE_PX, TOOLBAR_FLIP_CLEARANCE_PX, TOOLBAR_GAP_PX } from "./spatialTextModel.js";

const finite = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/**
 * Scene rect -> client (viewport) rect, using Excalidraw's transform:
 *   client = (scene + scroll) * zoom + canvasOrigin
 * `appState` supplies scrollX/scrollY/zoom; `origin` is the canvas element's top-left in client pixels.
 */
export function sceneRectToClientRect(rect, appState = {}, origin = { left: 0, top: 0 }) {
  const zoom = Math.max(0.0001, finite(appState.zoom?.value ?? appState.zoom, 1));
  const scrollX = finite(appState.scrollX);
  const scrollY = finite(appState.scrollY);
  const left = (finite(rect.x) + scrollX) * zoom + finite(origin.left);
  const top = (finite(rect.y) + scrollY) * zoom + finite(origin.top);
  const width = finite(rect.width) * zoom;
  const height = finite(rect.height) * zoom;
  return { left, top, right: left + width, bottom: top + height, width, height };
}

/**
 * Where to put the toolbar.
 *  - default: `gap` px below the element's bottom edge
 *  - when the visible clearance under the element is < `flipClearance`, `gap` px above its top edge
 *  - horizontally centred on the element and clamped inside the viewport
 * `element` and `viewport` are client rects ({ left, top, right, bottom }).
 */
export function computeBelowToolbarPlacement({
  element,
  toolbar,
  viewport,
  gap = TOOLBAR_GAP_PX,
  flipClearance = TOOLBAR_FLIP_CLEARANCE_PX,
  edge = TOOLBAR_EDGE_PX,
}) {
  const tw = Math.max(0, finite(toolbar?.width));
  const th = Math.max(0, finite(toolbar?.height));
  const vLeft = finite(viewport.left);
  const vTop = finite(viewport.top);
  const vRight = finite(viewport.right, vLeft + finite(viewport.width));
  const vBottom = finite(viewport.bottom, vTop + finite(viewport.height));

  const clearanceBelow = vBottom - finite(element.bottom);
  const clearanceAbove = finite(element.top) - vTop;
  const wantsAbove = clearanceBelow < flipClearance;
  // Only flip when the toolbar actually fits above; otherwise stay below and clamp (never off-screen).
  const fitsAbove = clearanceAbove >= th + gap;
  const placement = wantsAbove && fitsAbove ? "above" : "below";

  let top = placement === "above" ? finite(element.top) - gap - th : finite(element.bottom) + gap;
  const maxTop = Math.max(vTop + edge, vBottom - th - edge);
  top = Math.min(Math.max(top, vTop + edge), maxTop);

  const centre = (finite(element.left) + finite(element.right)) / 2;
  let left = centre - tw / 2;
  const maxLeft = Math.max(vLeft + edge, vRight - tw - edge);
  left = Math.min(Math.max(left, vLeft + edge), maxLeft);

  return { left: Math.round(left * 100) / 100, top: Math.round(top * 100) / 100, placement };
}

/** True when the element lies completely outside the viewport (toolbar should hide rather than pin to an edge). */
export function isRectOutsideViewport(element, viewport) {
  return finite(element.right) < finite(viewport.left)
    || finite(element.left) > finite(viewport.right, finite(viewport.left) + finite(viewport.width))
    || finite(element.bottom) < finite(viewport.top)
    || finite(element.top) > finite(viewport.bottom, finite(viewport.top) + finite(viewport.height));
}

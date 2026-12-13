// Click-to-place helpers for the Icon Library.
//
// Drag-and-drop keeps using the exact pointer position. These helpers only
// serve the single-click / "+" button path, where we pick a point for the user.

export const CLICK_STAGGER_STEP = 24;
export const CLICK_STAGGER_WRAP = 8;
// Never treat a sliver of canvas as "the open workspace"; below this width
// (e.g. a full-width drawer on a phone) fall back to the whole canvas.
export const MIN_VISIBLE_CANVAS_WIDTH = 160;

/**
 * Centre (in client/viewport pixels) of the part of the canvas that is not
 * covered by the left-hand Icon Library drawer.
 *
 * @param {{left:number,right:number,top:number,bottom:number}} canvasRect
 * @param {{left:number,right:number,width?:number}|null} panelRect
 */
export function getUnobstructedCanvasCenter(canvasRect, panelRect, minWidth = MIN_VISIBLE_CANVAS_WIDTH) {
  let left = canvasRect.left;
  const panelOverlapsCanvas =
    panelRect &&
    (panelRect.width ?? panelRect.right - panelRect.left) > 0 &&
    panelRect.right > canvasRect.left &&
    panelRect.left < canvasRect.right;
  if (panelOverlapsCanvas && canvasRect.right - panelRect.right >= minWidth) {
    left = Math.max(left, panelRect.right);
  }
  return {
    x: (left + canvasRect.right) / 2,
    y: (canvasRect.top + canvasRect.bottom) / 2,
  };
}

/**
 * Stagger consecutive click insertions while the viewport has not moved.
 * Returns the next tracker state plus the client-pixel offset to apply.
 *
 * @param {{key:string,count:number}} previous
 * @param {string} viewportKey  changes whenever scroll / zoom / visible centre changes
 */
export function nextClickStagger(previous, viewportKey, step = CLICK_STAGGER_STEP, wrap = CLICK_STAGGER_WRAP) {
  const count = previous?.key === viewportKey ? previous.count + 1 : 0;
  const offset = (count % wrap) * step;
  return { state: { key: viewportKey, count }, offset };
}

export function makeViewportKey(appState, center) {
  const zoom = appState?.zoom?.value || 1;
  return [appState?.scrollX || 0, appState?.scrollY || 0, zoom, Math.round(center.x), Math.round(center.y)].join("|");
}

// Where the style bar (stroke, fill, width...) of the current tool sits: bottom centre, or one row up when the window is
// too narrow for it to share the bottom row with the tool button (left) and the Quick to-do / Map / Focus buttons (right).

const EDGE = 8;
const BOTTOM_GAP = 16;
export const DOCK_SIDE_CLEARANCE = 160; // the wider of the two corner groups, mirrored because the bar is centred
export const DOCK_RAISED_LEFT = 60; // clears the open tool palette, which grows upward from the bottom-left corner
export const DOCK_RAISED_GAP = 66; // clears the bottom row of round buttons

/** All values in CSS px. `contentWidth` is the bar's full width, before it is limited or scrolled. */
export function placeContextualDock({ canvasLeft = 0, canvasTop = 0, canvasWidth, bottom, contentWidth, dockHeight }) {
  const raised = contentWidth > canvasWidth - DOCK_SIDE_CLEARANCE * 2;
  const inset = raised ? DOCK_RAISED_LEFT : EDGE;
  const maxWidth = Math.max(0, canvasWidth - inset - EDGE);
  const width = Math.min(contentWidth, maxWidth);
  const centred = canvasLeft + (canvasWidth - width) / 2;
  return {
    raised,
    maxWidth,
    left: Math.max(canvasLeft + inset, Math.min(centred, canvasLeft + canvasWidth - EDGE - width)),
    top: Math.max(canvasTop + EDGE, bottom - dockHeight - (raised ? DOCK_RAISED_GAP : BOTTOM_GAP)),
  };
}

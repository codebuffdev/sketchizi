// Where the options bar (colours, width, style...) of the current tool sits: bottom centre beside the vertical tools,
// one row up when the window is too narrow for that, or directly above the row of tools on a phone.

const EDGE = 8;
const BOTTOM_GAP = 10;
const TOOLS_GAP = 10; // between the options bar and the drawing tools
export const DOCK_SIDE_CLEARANCE = 140; // the wider of the two corner groups, mirrored because the bar is centred
export const DOCK_RAISED_GAP = 56; // clears the bottom row of round buttons

/**
 * All values in CSS px. `contentWidth` is the bar's full width, before it is limited or scrolled. `leftTaken` is where
 * the view bar at the bottom left ends: the options share its row, moved right if they must. `toolRowTop` is the
 * top of the phone's row of tools, or null when the tools stand along the left edge up to `toolsRight`.
 */
export function placeContextualDock({
  leftTaken = 0, canvasLeft = 0, canvasTop = 0, canvasWidth, bottom, contentWidth, dockHeight, toolRowTop = null, toolsRight = canvasLeft,
}) {
  const clampTop = (top) => Math.max(canvasTop + EDGE, top);
  if (toolRowTop !== null) {
    const maxWidth = Math.max(0, canvasWidth - EDGE * 2);
    const width = Math.min(contentWidth, maxWidth);
    // A phone on its side has room for the options beside the tools, in the same row.
    const beside = toolsRight + TOOLS_GAP;
    if (beside + width <= canvasLeft + canvasWidth - EDGE) return { raised: false, maxWidth, left: beside, top: clampTop(toolRowTop - 3) };
    return { raised: true, maxWidth, left: canvasLeft + (canvasWidth - width) / 2, top: clampTop(toolRowTop - TOOLS_GAP + 2 - dockHeight) };
  }
  const besideView = leftTaken ? leftTaken - canvasLeft + TOOLS_GAP : 0;
  const raised = besideView ? contentWidth > canvasWidth - besideView - EDGE : contentWidth > canvasWidth - DOCK_SIDE_CLEARANCE * 2;
  const inset = raised ? Math.max(EDGE, toolsRight - canvasLeft + TOOLS_GAP) : besideView || EDGE;
  const maxWidth = Math.max(0, canvasWidth - inset - EDGE);
  const width = Math.min(contentWidth, maxWidth);
  const centred = canvasLeft + (canvasWidth - width) / 2;
  return {
    raised,
    maxWidth,
    left: Math.max(canvasLeft + inset, Math.min(centred, canvasLeft + canvasWidth - EDGE - width)),
    top: clampTop(bottom - dockHeight - (raised ? DOCK_RAISED_GAP : BOTTOM_GAP)),
  };
}

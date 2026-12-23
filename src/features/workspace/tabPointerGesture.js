// Pointer helpers for the top tab bar (components/app/CanvasTabs.jsx).
//
// Why this exists: tabs used native HTML5 drag-and-drop (`draggable`). The browser starts a native drag
// after only a few pixels of mouse movement and then never dispatches `click`, so a normal click with a
// little jitter was swallowed. Reordering is now pointer-based with an explicit activation distance, the
// same idea as @dnd-kit's `activationConstraint: { distance: 6 }`: below the distance it is always a click.

export const TAB_DRAG_ACTIVATION_DISTANCE = 6;
export const TAB_ID_ATTRIBUTE = "data-canvas-tab-id";
// Passive, non-modal dismiss backdrops that sit above the tab bar (Task inspector drawer: aria-modal="false").
// A press on one of these over a tab must still switch to that tab, in addition to dismissing the drawer.
// Real modal dialogs are deliberately not listed: they are supposed to block the tab bar.
export const PASSIVE_BACKDROP_SELECTOR = ".tm-scrim";
export const MAX_VISIBLE_TABS = 3;
export const MAX_VISIBLE_TABS_WIDE = 5; // browser tab, 1440px and wider

export function exceedsDragActivation(dx, dy, distance = TAB_DRAG_ACTIVATION_DISTANCE) {
  return Math.hypot(dx, dy) >= distance;
}

// One pointer press on a tab. `move()` flips to dragging only once the pointer has travelled `distance`;
// `release()` says whether the gesture ended as a reorder drag or as a plain tap.
export function createTabPress({ id, x, y, canDrag = true, viaBackdrop = false, pointerId = 0, seq = 0, distance = TAB_DRAG_ACTIVATION_DISTANCE }) {
  let dragging = false;
  return {
    id, viaBackdrop, pointerId, seq,
    get dragging() { return dragging; },
    move(nextX, nextY) {
      if (!dragging && canDrag && exceedsDragActivation(nextX - x, nextY - y, distance)) dragging = true;
      return dragging;
    },
    release() { return dragging ? "drag" : "tap"; },
  };
}

export function isPassiveBackdrop(target) {
  return Boolean(target?.closest?.(PASSIVE_BACKDROP_SELECTOR));
}

// The tab under a screen point, looking through any overlay on top of it.
export function tabIdAtPoint(doc, x, y, root = null) {
  const stack = doc?.elementsFromPoint?.(x, y) || [];
  for (const node of stack) {
    const tab = node.closest?.(`[${TAB_ID_ATTRIBUTE}]`);
    if (tab && (!root || root.contains(tab))) return tab.getAttribute(TAB_ID_ATTRIBUTE);
  }
  return null;
}

// If Excalidraw's inline text editor is open, blur it so Excalidraw commits the text *before* the tab
// snapshot is captured. Safari/Firefox on macOS do not move focus on a button press, so without this the
// editor would stay open across a tab switch. Returns true when an editor was committed.
export function commitCanvasTextEditor(doc) {
  const active = doc?.activeElement;
  if (!active || typeof active.blur !== "function") return false;
  if (!active.closest?.(".excalidraw-textEditorContainer, .excalidraw-wysiwyg")) return false;
  active.blur();
  return true;
}

// Fewer tabs stay in the bar on narrow screens; the rest move into the "+N" overflow menu instead of
// squeezing the active tab's title.
export function visibleTabLimit(width, max = MAX_VISIBLE_TABS) {
  if (!Number.isFinite(width)) return max;
  if (width < 760) return 1;
  if (width < 1100) return Math.min(2, max);
  if (width < 1280) return Math.min(3, max);
  if (width < 1440) return Math.min(4, max);
  return max;
}

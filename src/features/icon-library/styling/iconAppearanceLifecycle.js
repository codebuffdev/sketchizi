// Lifecycle rules for the Icon Appearance inspector (no React, no DOM, no Excalidraw):
//
//   insert Essential icon -> UNLOCKED + inspector open -> "Done" -> LOCKED (canvas stays clean)
//   LOCKED + direct single click -> corner Pencil -> UNLOCKED + inspector open
//
// "Unlocked" is per-icon, session-only editor state. It is deliberately NOT stored in the scene:
// it must not create undo steps, sync to collaborators, or survive a reload (a reloaded or pasted
// icon is always locked, so selecting it never pops a panel over the canvas).

/** Pointer travel (px) from pointerdown above which a gesture is a drag, not a click. */
export const DRAG_THRESHOLD_PX = 5;

/** "click" up to and including the threshold, "drag" beyond it. */
export function classifyGesture(down, up, threshold = DRAG_THRESHOLD_PX) {
  if (!down || !up) return "click";
  return Math.hypot(up.x - down.x, up.y - down.y) > threshold ? "drag" : "click";
}

export function pointInRect(point, rect) {
  if (!point || !rect) return false;
  return point.x >= rect.left && point.x <= rect.left + rect.width && point.y >= rect.top && point.y <= rect.top + rect.height;
}

/**
 * A "direct single click" selected the icon: a plain click (no Shift/Meta/Ctrl, not a drag) that began on the
 * icon itself. Marquee/group selection starts on empty canvas, so it never qualifies.
 */
export function isDirectSingleClick({ gesture, additive = false, downInsideIcon = false, singleSelected = false } = {}) {
  return Boolean(gesture === "click" && !additive && downInsideIcon && singleSelected);
}

/** The inspector is open exactly while the one selected Essential icon is unlocked. */
export function shouldPanelBeOpen({ singleId = null, unlocked = false } = {}) {
  return Boolean(singleId && unlocked);
}

/**
 * The top-right Pencil shows whenever exactly one Essential icon is selected, its inspector is closed and it is
 * not being dragged. It is derived from selection state only (no transient click flags), so canvas re-renders
 * can never make it disappear.
 */
export function shouldShowEditTrigger({ singleId = null, unlocked = false, dragging = false } = {}) {
  return Boolean(singleId && !unlocked && !dragging);
}

/** Tiny observable set of unlocked icon ids (works with React's useSyncExternalStore). */
export function createAppearanceSession() {
  const unlocked = new Set();
  const listeners = new Set();
  let version = 0;
  const emit = () => { version += 1; listeners.forEach((listener) => listener()); };
  return {
    isUnlocked: (id) => unlocked.has(id),
    unlock(id) { if (id && !unlocked.has(id)) { unlocked.add(id); emit(); } },
    lock(id) { if (id && unlocked.delete(id)) emit(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    getVersion: () => version,
  };
}

export const appearanceSession = createAppearanceSession();

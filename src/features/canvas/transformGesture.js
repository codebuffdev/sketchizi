// Excalidraw fires onChange for every pointer sample of a move / resize / rotate. Doing the full
// scene pipeline (relationship sync, whole-scene serialisation for dirty tracking, autosave
// bookkeeping, collaboration diffing, dock re-renders) on each of those samples is what makes
// dragging feel heavy. These helpers let callers recognise "the user is mid-gesture" so that work
// can wait for the gesture to settle, while anything that has to look live (the element itself,
// connectors, guides, overlays that follow it) keeps running every frame.

/**
 * True while the user is dragging, resizing or rotating the selection, or dragging a point of a
 * line / arrow. Freehand drawing and text editing are separate paths and are deliberately not
 * included here.
 */
export function isTransformGestureActive(appState) {
  if (!appState) return false;
  return Boolean(
    appState.selectedElementsAreBeingDragged
    || appState.isResizing
    || appState.isRotating
    || appState.resizingElement
    || appState.selectedLinearElement?.isDragging,
  );
}

/**
 * Stable key for *which* elements are selected (ids only, never versions). A gesture that changes
 * the selection (for example the pointer-down that selects the element about to be dragged) must
 * still run the normal pipeline straight away, so callers compare this key between changes.
 */
export function selectedIdsKey(appState) {
  const selected = appState?.selectedElementIds;
  if (!selected) return "";
  const ids = [];
  for (const id in selected) if (selected[id]) ids.push(id);
  return ids.length > 1 ? ids.sort().join(",") : (ids[0] || "");
}

// Excalidraw creates shapes and lines from `currentItemStrokeWidthKey`, which has no step for 6px, so a 6px shape came
// out at 4px. The dock's number is exact: put it on the element as soon as it exists, before its first visible frame.
const WIDTH_TYPES = new Set(["rectangle", "diamond", "ellipse", "line", "arrow"]);

/** Width the element being drawn should have, or null when it is already right (or its width is not the dock's). */
export function newShapeStrokeWidth(appState) {
  const element = appState?.newElement;
  if (!element || !WIDTH_TYPES.has(element.type)) return null;
  const width = Number(appState.currentItemStrokeWidth);
  return Number.isFinite(width) && width > 0 && element.strokeWidth !== width ? width : null;
}

/** Corrects each new shape once. It is part of drawing the shape, so it adds no undo step. Returns unsubscribe. */
export function attachNewShapeStrokeWidth(api) {
  if (!api?.onChange || !api.mutateElement) return () => {};
  let handledId = null;
  return api.onChange((_elements, appState) => {
    const id = appState?.newElement?.id;
    if (!id || id === handledId) return;
    handledId = id;
    const strokeWidth = newShapeStrokeWidth(appState);
    if (strokeWidth !== null) api.mutateElement(appState.newElement, { strokeWidth });
  });
}

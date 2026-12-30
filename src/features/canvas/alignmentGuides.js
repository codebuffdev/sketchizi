export function getElementBounds(element) {
  const x = Number(element.x) || 0;
  const y = Number(element.y) || 0;
  const width = Math.max(0, Number(element.width) || 0);
  const height = Math.max(0, Number(element.height) || 0);
  return { left: x, right: x + width, centerX: x + width / 2, top: y, bottom: y + height, centerY: y + height / 2, width, height };
}

/**
 * Elements worth testing for guides during a drag: the selection plus whatever lies in or near the visible area.
 * A guide to something off screen cannot be seen, and on a large board testing every element on every drag frame
 * was a large share of the frame. `margin` is a fraction of the viewport added on each side.
 */
export function elementsNearViewport(elements, appState, selectedIds, margin = 0.5) {
  if (!Array.isArray(elements)) return [];
  const zoom = Math.max(0.05, Number(appState?.zoom?.value ?? appState?.zoom) || 1);
  const width = Number(appState?.width) || 0;
  const height = Number(appState?.height) || 0;
  if (!width || !height) return elements;
  const viewW = width / zoom;
  const viewH = height / zoom;
  const left = -(Number(appState.scrollX) || 0) - viewW * margin;
  const top = -(Number(appState.scrollY) || 0) - viewH * margin;
  const right = left + viewW * (1 + 2 * margin);
  const bottom = top + viewH * (1 + 2 * margin);
  return elements.filter((element) => {
    if (!element) return false;
    if (selectedIds?.has?.(element.id)) return true;
    const b = getElementBounds(element);
    return b.right >= left && b.left <= right && b.bottom >= top && b.top <= bottom;
  });
}

/** Coordinates relative to the Excalidraw viewport, not the browser window. */
export function sceneToCanvasPixel(value, scroll, zoom) {
  return ((Number(value) || 0) + (Number(scroll) || 0)) * (Number(zoom) || 1);
}

/** Client (window) pixels -> scene coordinates for a given viewport. */
export function clientToScene(clientX, clientY, viewportRect, appState) {
  const zoom = Math.max(0.1, Number(appState?.zoom?.value ?? appState?.zoom) || 1);
  return {
    x: (clientX - viewportRect.left) / zoom - (Number(appState?.scrollX) || 0),
    y: (clientY - viewportRect.top) / zoom - (Number(appState?.scrollY) || 0),
    zoom,
  };
}

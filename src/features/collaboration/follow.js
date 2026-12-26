const MIN_ZOOM = 0.1;
const MAX_ZOOM = 30;
const GLIDE = 0.25; // how much of the way the view goes in one frame

/** The part of the canvas on someone's screen, in canvas coordinates. */
export function viewOf(appState) {
  const zoom = Number(appState?.zoom?.value) || 1;
  const round = (value) => Math.round(value * 10) / 10;
  return { x: round(-appState.scrollX), y: round(-appState.scrollY), width: round(appState.width / zoom), height: round(appState.height / zoom) };
}

const centredOn = (x, y, zoom, appState) => ({ zoom, scrollX: appState.width / 2 / zoom - x, scrollY: appState.height / 2 / zoom - y });

/** The camera that shows what someone else sees, all of it, on a screen of another size. */
export function cameraForView(view, appState) {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(appState.width / view.width, appState.height / view.height)));
  return centredOn(view.x + view.width / 2, view.y + view.height / 2, zoom, appState);
}

/** The camera that puts a point in the middle at the present zoom. */
export const cameraForPoint = (point, appState) => centredOn(point.x, point.y, Number(appState.zoom?.value) || 1, appState);

/** Whether a point is well inside the screen, so that following a pointer does not move the view for every move. */
export function isComfortable(point, appState) {
  const view = viewOf(appState);
  const inside = (value, start, size) => value > start + size * 0.12 && value < start + size * 0.88;
  return inside(point.x, view.x, view.width) && inside(point.y, view.y, view.height);
}

/** One frame of the way from the present camera to another one; ends exactly there. */
export function stepCamera(appState, target) {
  const zoom = Number(appState.zoom?.value) || 1;
  const near = Math.abs(target.zoom - zoom) < 0.002 * zoom
    && Math.abs(target.scrollX - appState.scrollX) * zoom < 0.5 && Math.abs(target.scrollY - appState.scrollY) * zoom < 0.5;
  if (near) return target;
  // Between two views the middle of the screen goes in a straight line, whatever the zoom does.
  const middle = (camera) => [appState.width / 2 / camera.zoom - camera.scrollX, appState.height / 2 / camera.zoom - camera.scrollY];
  const [fromX, fromY] = middle({ zoom, scrollX: appState.scrollX, scrollY: appState.scrollY });
  const [toX, toY] = middle(target);
  return centredOn(fromX + (toX - fromX) * GLIDE, fromY + (toY - fromY) * GLIDE, zoom * (target.zoom / zoom) ** GLIDE, appState);
}

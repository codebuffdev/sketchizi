import { barRoom } from "./barRoom.js";

// One shape without a position, size or angle would leave the whole view at "not a number": an empty, stuck canvas.
const isPlaced = (element) => [element.x, element.y, element.width, element.height, element.angle].every(Number.isFinite);

/**
 * Moves the view to `target` (elements on the canvas, or [left, top, right, bottom]), clear of the top bar and the
 * drawing dock, or of `top` and `bottom` pixels there. It zooms out as far as needed; with `keepZoom` it only moves. False when there is nothing to show.
 *
 * This is the one place that asks the editor for it. The editor's old scrollToContent() no longer exists, and calls
 * written as `api.scrollToContent?.(…)` did nothing without a word.
 */
export function showElements(api, target, { animate = true, keepZoom = false, top = 72, bottom = 88 } = {}) {
  if (typeof api?.setViewport !== "function" || !Array.isArray(target)) return false;
  const shown = typeof target[0] === "number" ? target : target.filter((element) => element && !element.isDeleted && isPlaced(element));
  if (!shown.length) return false;
  const phone = (globalThis.innerWidth || 1280) < 760;
  api.setViewport({
    target: shown, fit: keepZoom ? "none" : "scale-down", animation: animate,
    offsets: { top: top + barRoom(api.getAppState?.().offsetTop), right: phone ? 16 : 32, bottom, left: phone ? 16 : 88 },
  });
  return true;
}

/**
 * Shows a drawing that was just opened as a whole. An editor that is still starting puts its view back to the corner
 * when its first scene is in, so there it waits for that moment.
 */
export function showOpenedDrawing(api, elements) {
  if (typeof api?.onEvent !== "function") return void showElements(api, elements, { animate: false });
  api.onEvent("editor:initialize", () => showElements(api, elements, { animate: false })); // at once when that is past
}

/** Whether saved view settings say where the canvas was left, so opening it must not move it. */
export const hasSavedView = (view) => Number.isFinite(view?.scrollX) && Number.isFinite(view?.scrollY) && Boolean(view?.zoom);

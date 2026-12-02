import { convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { DEFAULT_FRAME_SIZE, FRAME_ORDER_KEY, getFrameViewport } from "./frameModel.js";

/** One native Excalidraw frame element (empty), numbered for the storyboard order. */
export function createFrameElement({ x, y, width, height, name, order }) {
  return convertToExcalidrawElements([
    {
      type: "frame",
      x,
      y,
      width,
      height,
      name,
      children: [],
      customData: { [FRAME_ORDER_KEY]: order },
    },
  ])[0];
}

/**
 * Initial scene for a brand-new Frames tab: "Frame 1" (1280 x 720) centred in
 * the viewport, so the board opens ready to use rather than as an empty void.
 *
 * @param {{width?:number,height?:number}} viewport  canvas size in px (falls back to the window)
 */
export function createFramesScaffold(viewport = {}) {
  const size = {
    width: Math.round(viewport.width || (typeof window !== "undefined" ? window.innerWidth : 0) || 1440),
    height: Math.round(viewport.height || (typeof window !== "undefined" ? window.innerHeight : 0) || 900),
  };
  const frame = createFrameElement({ x: 0, y: 0, ...DEFAULT_FRAME_SIZE, name: "Frame 1", order: 1 });
  // Never zoom in past 100% on open; shrink only when the viewport is smaller than the frame.
  const view = getFrameViewport(frame, size, { maxZoom: 1 });
  return {
    elements: [frame],
    appState: view
      ? { scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } }
      : { scrollX: 0, scrollY: 0, zoom: { value: 1 } },
  };
}

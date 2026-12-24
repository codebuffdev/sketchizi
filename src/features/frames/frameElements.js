import { convertToExcalidrawElements } from "../canvas/convertElements.js";
import { DEFAULT_FRAME_SIZE, FRAME_GAP, FRAME_ORDER_KEY, FRAME_EDIT_HEIGHT_FACTOR, getEditInsets, getFrameViewport } from "./frameModel.js";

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
 * Initial scene for a brand-new Frames tab: "Frame 1" (960 x 560) centred in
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
  // Same fit the navigator uses, so Frame 1 opens focused exactly as it will look after any hop.
  // The canvas runs under the floating header from the window's top edge, or starts below the installed app's title
  // bar; with no live canvas to ask (a document tab is open) take the top edge.
  const windowHeight = (typeof window !== "undefined" && window.innerHeight) || size.height;
  const insets = getEditInsets({ windowHeight, offsetTop: Number(viewport.offsetTop) || 0, canvasHeight: windowHeight });
  const view = getFrameViewport(frame, size, { maxZoom: 2, neighbourGap: FRAME_GAP, ...insets, heightFactor: FRAME_EDIT_HEIGHT_FACTOR });
  return {
    elements: [frame],
    appState: view
      ? { scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } }
      : { scrollX: 0, scrollY: 0, zoom: { value: 1 } },
  };
}

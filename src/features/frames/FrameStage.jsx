import { useEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { canvasColorForScene } from "../navigation/canvasColors.js";
import { FRAME_GRID_SIZE, getFrameBackdrop, getFrameScreenRect } from "./frameModel.js";
import { readBoard } from "./frameBoard.js";

const retry = (fn) => {
  // A tab switch replaces the scene a tick later; apply now and once more after it settles.
  fn();
  const raf = requestAnimationFrame(() => requestAnimationFrame(fn));
  return () => cancelAnimationFrame(raf);
};

/**
 * Drives the Frames canvas surface:
 *  - edit: steel-mist backdrop + a 28px grid overlay + a ring on the active frame
 *  - present: solid, grid-free stage; frame outline/name hidden and content clipped to the frame
 * Renders nothing but the two non-interactive edit overlays.
 * A normal canvas (`storyboard` false) keeps its own background and look; only the presenting part applies there.
 */
export default function FrameStage({ storyboard = true, apiRef, apiReady, activeCanvasId, isDarkTheme, presenting, lockRef }) {
  const gridRef = useRef(null);
  const ringRef = useRef(null);

  // Backdrop colour (stored pre-filter so Excalidraw's dark filter renders the exact hex).
  useEffect(() => {
    const api = apiRef.current;
    if (!storyboard || !apiReady || !api?.updateScene) return undefined;
    const color = canvasColorForScene(getFrameBackdrop(isDarkTheme, presenting), Boolean(isDarkTheme));
    const apply = () => {
      if (String(api.getAppState()?.viewBackgroundColor || "").toLowerCase() === color) return;
      api.updateScene({ appState: { viewBackgroundColor: color }, captureUpdate: CaptureUpdateAction.NEVER });
    };
    return retry(apply);
  }, [apiRef, apiReady, activeCanvasId, isDarkTheme, presenting, storyboard]);

  // Present: no frame outline or label, everything clipped to the frame; restored on exit.
  useEffect(() => {
    const api = apiRef.current;
    if (!presenting || !api?.updateScene) return undefined;
    const previous = api.getAppState()?.frameRendering;
    api.updateScene({
      appState: { frameRendering: { ...(previous || {}), enabled: true, clip: true, name: false, outline: false } },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    return () => {
      api.updateScene({
        appState: { frameRendering: previous || { enabled: true, clip: true, name: true, outline: true } },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };
  }, [apiRef, presenting]);

  // Grid + ring track pan/zoom by mutating styles directly (no React render per camera frame).
  useEffect(() => {
    const api = apiRef.current;
    if (!storyboard || presenting || !apiReady || !api?.onChange) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const state = api.getAppState();
      const zoom = Number(state.zoom?.value ?? state.zoom) || 1;
      const left = Number(state.offsetLeft) || 0;
      const top = Number(state.offsetTop) || 0;
      const grid = gridRef.current;
      const { frames, index } = readBoard(api, lockRef?.current);
      if (grid) {
        const step = FRAME_GRID_SIZE * zoom;
        const mod = (value) => ((value % step) + step) % step;
        const scrollX = Number(state.scrollX) || 0;
        const scrollY = Number(state.scrollY) || 0;
        // The grid exists only inside frames: clip the overlay to the union of the frame rectangles
        // (coordinates are relative to the overlay, which sits at the canvas origin).
        const clip = frames.length
          ? `path("${frames.map((frame) => {
            const x = ((frame.x + scrollX) * zoom).toFixed(1);
            const y = ((frame.y + scrollY) * zoom).toFixed(1);
            return `M${x} ${y}h${(frame.width * zoom).toFixed(1)}v${(frame.height * zoom).toFixed(1)}h${(-frame.width * zoom).toFixed(1)}z`;
          }).join("")}")`
          : "inset(100%)";
        grid.style.cssText = `left:${left}px;top:${top}px;width:${state.width}px;height:${state.height}px;clip-path:${clip};` +
          `background-size:${step}px ${step}px;background-position:${mod(scrollX * zoom)}px ${mod(scrollY * zoom)}px;`;
      }
      const ring = ringRef.current;
      if (ring) {
        const rect = frames[index] ? getFrameScreenRect(frames[index], state) : null;
        ring.style.cssText = rect
          ? `display:block;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`
          : "display:none;";
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    const unsubscribe = api.onChange(schedule);
    window.addEventListener("resize", schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", schedule);
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, [apiRef, apiReady, activeCanvasId, presenting, lockRef, storyboard]);

  if (presenting) return null;
  if (!storyboard) return null;
  return (
    <>
      <div ref={gridRef} className="sk-frame-grid" aria-hidden="true" data-testid="frame-grid" />
      <div ref={ringRef} className="sk-frame-ring" aria-hidden="true" data-testid="frame-ring" />
    </>
  );
}

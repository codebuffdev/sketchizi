import { useEffect, useRef } from "react";
import { getGridFill, paintGridFills } from "../../features/canvas/gridFill.js";

/**
 * Paints grid fills (see features/canvas/gridFill.js) on a canvas laid over
 * the Excalidraw viewport. Non-interactive; repaints on scene change, pan,
 * zoom and drag. Text and opaque shapes above a grid shape are knocked out.
 */
export default function GridFillLayer({ apiRef, canvasRootRef, canvasRevision = 0 }) {
  const canvasRef = useRef(null);
  const paintRef = useRef(() => {});
  const scheduleRef = useRef(() => {});

  // What the canvas currently shows, so frames with nothing to paint (the common case: no grid-filled shape in
  // the scene) skip the layout reads, the full-viewport clear and the style writes entirely.
  const paintedRef = useRef(false);
  const styleRef = useRef({});

  paintRef.current = () => {
    const canvas = canvasRef.current;
    const api = apiRef?.current;
    const root = canvasRootRef?.current;
    if (!canvas || !api || !root) return;
    const elements = api.getSceneElements?.() || [];
    const hasGridFill = elements.some((el) => !el.isDeleted && getGridFill(el));
    if (!hasGridFill && !paintedRef.current) return;
    const ctx = canvas.getContext("2d");
    const viewport = root.querySelector(".excalidraw") || root;
    const rect = viewport.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    // Style writes are DOM mutations that wake every document-wide observer; only write what changed.
    const setStyle = (name, value) => {
      if (styleRef.current[name] === value) return;
      styleRef.current[name] = value;
      canvas.style[name] = value;
    };
    setStyle("left", `${rect.left - rootRect.left}px`);
    setStyle("top", `${rect.top - rootRect.top}px`);
    setStyle("width", `${rect.width}px`);
    setStyle("height", `${rect.height}px`);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintedRef.current = false;
    if (!hasGridFill) return;
    const appState = api.getAppState?.() || {};
    const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
    // Same mapping as sceneToCanvasPixel: (scene + scroll) * zoom.
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * zoom * (Number(appState.scrollX) || 0), dpr * zoom * (Number(appState.scrollY) || 0));
    paintGridFills(ctx, elements);
    paintedRef.current = true;
    setStyle("filter", appState.theme === "dark" ? "invert(93%) hue-rotate(180deg)" : "none");
  };

  useEffect(() => {
    let frame = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paintRef.current(); }); };
    scheduleRef.current = schedule;
    const events = ["pointermove", "pointerup", "wheel", "keydown", "keyup", "resize"];
    events.forEach((name) => window.addEventListener(name, schedule, { passive: true }));
    schedule();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scheduleRef.current = () => {};
      events.forEach((name) => window.removeEventListener(name, schedule));
    };
  }, []);
  // A scene change joins the same once-per-frame paint as pointer / wheel input instead of painting a second
  // time in the same frame (each paint resizes and clears a full-viewport canvas).
  useEffect(() => { scheduleRef.current(); }, [canvasRevision]);

  return <canvas ref={canvasRef} className="sketchizi-grid-fill-layer" aria-hidden="true" />;
}

import { useEffect, useRef, useState } from "react";
import { fullSlide, isFull, moveSlide, zoomSlide } from "./slideZoom.js";

const CLOSER = 2.5; // what Z does
const REST_MS = 400; // the last turns of a wheel or trackpad do not zoom the slide that was just opened

/**
 * Zooming and moving the slide that is presented. `show(rect, animate)` moves the camera; the full slide is shown again by
 * going to it, and `left()` says that this happens.
 */
export default function useSlideZoom({ apiRef, frame, show }) {
  const [zoomed, setZoomed] = useState(false);
  const rectRef = useRef(null); // where the slide is going; null for the full slide
  const pointerRef = useRef(null);
  const restRef = useRef(0);
  const latest = useRef({ frame, show });
  latest.current = { frame, show };

  const change = (next, animate = false) => {
    const { frame: slide, show: move } = latest.current;
    const state = apiRef.current?.getAppState();
    if (!slide || !state) return;
    const size = { width: state.width, height: state.height };
    const full = fullSlide(slide, size);
    const rect = next(rectRef.current || full, { frame: slide, full, size });
    const whole = isFull(rect, full);
    if (whole && !rectRef.current) return;
    rectRef.current = whole ? null : rect;
    setZoomed(!whole);
    move(whole ? full : rect, animate);
  };
  const middle = () => pointerRef.current || { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const zoomBy = (factor, { point = middle(), animate = false } = {}) => change((rect, slide) => zoomSlide(rect, factor, point, slide), animate);
  const act = useRef(null);
  act.current = {
    zoomed: () => Boolean(rectRef.current),
    left: () => { rectRef.current = null; restRef.current = performance.now() + REST_MS; setZoomed(false); },
    zoomBy,
    moveBy: (dx, dy) => change((rect, slide) => moveSlide(rect, dx, dy, slide)),
    toggle: (point) => zoomBy(rectRef.current ? 0 : CLOSER, { point: point || middle(), animate: true }),
  };

  useEffect(() => {
    const onMove = (event) => { pointerRef.current = { x: event.clientX, y: event.clientY }; };
    // Before the camera's own listener, which would stop a slide half-way.
    const onWheel = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (performance.now() < restRef.current || !event.deltaY) return;
      const lines = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const turn = Math.max(-240, Math.min(240, event.deltaY * lines));
      act.current.zoomBy(Math.exp(-turn * (event.ctrlKey ? 0.01 : 0.0022)), { point: { x: event.clientX, y: event.clientY } });
    };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    return () => { window.removeEventListener("pointermove", onMove, true); window.removeEventListener("wheel", onWheel, true); };
  }, []);

  return { zoomed, act };
}

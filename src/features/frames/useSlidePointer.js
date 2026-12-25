import { useRef } from "react";

const CLICK_PX = 8;

/**
 * The hand on the slide: a click goes on (or back, on the left third), the pen draws, dragging moves a slide that is
 * zoomed in, and two fingers zoom it.
 */
export default function useSlidePointer({ pen, laser, ink, zoom, onStep }) {
  const pointers = useRef(new Map());
  const press = useRef(null); // { x, y, moved } of a single pointer

  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const onPointerDown = (event) => {
    if (event.button) return;
    if (event.isPrimary) pointers.current.clear();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size > 1) { ink.cancel(); if (press.current) press.current.moved = true; return; }
    press.current = { x: event.clientX, y: event.clientY, moved: false };
    if (pen) ink.start(event);
  };

  const onPointerMove = (event) => {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;
    const now = { x: event.clientX, y: event.clientY };
    if (pointers.current.size === 2) {
      const before = spread();
      pointers.current.set(event.pointerId, now);
      const after = spread();
      zoom.current.zoomBy(after.distance / before.distance, { point: after });
      if (zoom.current.zoomed()) zoom.current.moveBy(after.x - before.x, after.y - before.y);
      return;
    }
    if (Math.hypot(now.x - press.current.x, now.y - press.current.y) > CLICK_PX) press.current.moved = true;
    if (pen) ink.draw(event);
    else if (!laser && press.current.moved && zoom.current.zoomed()) zoom.current.moveBy(now.x - last.x, now.y - last.y);
    pointers.current.set(event.pointerId, now);
  };

  const onPointerCancel = (event) => { pointers.current.delete(event.pointerId); ink.end(); };

  // Not on "click": after two fingers a browser may leave it out for the next tap.
  const onPointerUp = (event) => {
    const known = pointers.current.has(event.pointerId);
    onPointerCancel(event);
    // Drawing, pointing with the laser and moving the slide are not asking for the next one.
    if (!known || pen || pointers.current.size || press.current?.moved) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onStep(event.clientX - bounds.left < bounds.width / 3 ? -1 : 1);
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel };
}

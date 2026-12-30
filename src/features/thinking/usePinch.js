import { useEffect, useRef } from "react";

/**
 * Two fingers move and zoom the board. The first finger may already be dragging something: that drag ends where it is,
 * and nothing else happens until both fingers are up. `onPinch({ factor, x, y, dx, dy })` gets what changed, in px of the stage.
 */
export function usePinch(stageRef, onPinch) {
  const latest = useRef(onPinch);
  latest.current = onPinch;
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const fingers = new Map();
    let pinching = false;
    const middle = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, gap: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
    const onDown = (event) => {
      if (event.pointerType !== "touch" || event.target.closest?.(".tb-menu, .tb-toolbar, input, textarea")) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size < 2) return;
      event.stopPropagation();
      if (pinching) return;
      const [id, at] = [...fingers][0];
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: id, pointerType: "touch", clientX: at.x, clientY: at.y }));
      fingers.set(id, at);
      pinching = true;
    };
    const onMove = (event) => {
      if (!fingers.has(event.pointerId)) return;
      const before = fingers.size === 2 ? middle() : null;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!pinching) return;
      event.stopImmediatePropagation();
      if (!before) return;
      const now = middle(), box = stage.getBoundingClientRect();
      latest.current({ factor: now.gap / before.gap, x: now.x - box.left, y: now.y - box.top, dx: now.x - before.x, dy: now.y - before.y });
    };
    const onUp = (event) => { fingers.delete(event.pointerId); if (!fingers.size) pinching = false; };
    stage.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      stage.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [stageRef]);
}

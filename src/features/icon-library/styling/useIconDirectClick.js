import { useEffect, useRef, useState } from "react";
import { DRAG_THRESHOLD_PX, classifyGesture, isDirectSingleClick, pointInRect } from "./iconAppearanceLifecycle.js";

/**
 * Tracks whether the single selected icon got there by a direct click. Returns { directClickId, dragging }.
 * Excalidraw owns the real drag; this hook only measures the pointer gesture (> 5px = drag) so the corner
 * Pencil never shows after Shift+click, marquee/group selection, or while the icon is being dragged.
 * Pointer events on the Appearance UI itself ([data-icon-appearance-ui]) are ignored.
 */
export default function useIconDirectClick({ singleId, getRect }) {
  const [directClickId, setDirectClickId] = useState(null);
  const [dragging, setDragging] = useState(false);
  const singleRef = useRef(singleId);
  const rectRef = useRef(getRect);
  singleRef.current = singleId;
  rectRef.current = getRect;

  useEffect(() => {
    let down = null;
    const ownUi = (event) => Boolean(event.target?.closest?.("[data-icon-appearance-ui]"));
    const onDown = (event) => {
      if (ownUi(event) || !event.target?.closest?.(".excalidraw")) { down = null; return; }
      const additive = Boolean(event.shiftKey || event.metaKey || event.ctrlKey);
      down = { x: event.clientX, y: event.clientY, additive, insideIcon: pointInRect({ x: event.clientX, y: event.clientY }, rectRef.current?.()), dragged: false };
      if (additive) setDirectClickId(null);
    };
    const onMove = (event) => {
      if (!down || down.dragged) return;
      if (classifyGesture(down, { x: event.clientX, y: event.clientY }, DRAG_THRESHOLD_PX) === "drag") {
        down.dragged = true;
        setDragging(true);
        setDirectClickId(null);
      }
    };
    const onUp = (event) => {
      const start = down; down = null;
      setDragging(false);
      if (!start) return;
      const gesture = start.dragged ? "drag" : classifyGesture(start, { x: event.clientX, y: event.clientY });
      // Let Excalidraw commit the new selection before deciding.
      setTimeout(() => {
        const id = singleRef.current;
        if (isDirectSingleClick({ gesture, additive: start.additive, downInsideIcon: start.insideIcon, singleSelected: Boolean(id) })) setDirectClickId(id);
        else if (gesture === "drag" || start.additive) setDirectClickId(null);
      }, 0);
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
    };
  }, []);

  // Selection moved to something else (or nothing): the direct-click claim no longer applies.
  useEffect(() => { if (directClickId && directClickId !== singleId) setDirectClickId(null); }, [singleId, directClickId]);

  return { directClickId, dragging };
}

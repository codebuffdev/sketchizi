import { useLayoutEffect, useRef, useState } from "react";
import { OUTLINE_MAX, OUTLINE_MIN, clampOutlineWidth, loadOutlineWidth, saveOutlineWidth } from "./outlineWidth.js";

/**
 * The line between the outline and the page: drag it to make either one wider, double-click for the normal width.
 * It sits right after the outline and sets its width itself, so that dragging does not render the whole document.
 */
export default function OutlineDivider() {
  const lineRef = useRef(null), dragRef = useRef(null);
  const [width, setWidth] = useState(loadOutlineWidth);
  const [shown, setShown] = useState(null); // what is really on screen, for screen readers
  const [dragging, setDragging] = useState(false);
  const outline = () => lineRef.current.previousElementSibling;
  const fit = (value) => clampOutlineWidth(value, lineRef.current.parentElement.clientWidth);

  useLayoutEffect(() => {
    outline().style.width = width == null ? "" : `${width}px`;
    setShown(Math.round(outline().offsetWidth));
  }, [width]);

  const keep = (next) => { setWidth(next); saveOutlineWidth(next); };
  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); // no text selection, and the caret stays where it is in the page
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, from: outline().offsetWidth, last: null };
    setDragging(true);
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || (drag.last == null && Math.abs(event.clientX - drag.x) < 3)) return; // a click is not a drag
    drag.last = fit(drag.from + event.clientX - drag.x);
    setWidth(drag.last);
  };
  const onDragEnd = () => {
    if (dragRef.current?.last != null) saveOutlineWidth(dragRef.current.last);
    dragRef.current = null;
    setDragging(false);
  };
  const onKeyDown = (event) => {
    const now = outline().offsetWidth, step = event.shiftKey ? 40 : 16;
    const next = { ArrowLeft: now - step, ArrowRight: now + step, Home: OUTLINE_MIN, End: OUTLINE_MAX }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    keep(fit(next));
  };

  return (
    <div
      ref={lineRef} className={`mdt-divider${dragging ? " is-dragging" : ""}`} data-testid="markdown-outline-divider"
      role="separator" aria-orientation="vertical" aria-label="Resize outline" title="Drag to resize, double-click to reset"
      aria-valuemin={OUTLINE_MIN} aria-valuemax={OUTLINE_MAX} aria-valuenow={shown ?? undefined} tabIndex={0}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onLostPointerCapture={onDragEnd}
      onDoubleClick={() => keep(null)} onKeyDown={onKeyDown}
    />
  );
}

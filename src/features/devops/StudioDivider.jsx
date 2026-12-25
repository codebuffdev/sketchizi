import { useLayoutEffect, useRef, useState } from "react";
import { STUDIO_LEFT_MAX, STUDIO_LEFT_MIN, clampStudioShare, loadStudioShare, saveStudioShare } from "./studioShare.js";

/**
 * The line between the left side of a studio and its editor: drag it to make either one wider, double-click for the
 * normal width. It sets the width on the row it stands in itself, so that dragging does not render the whole studio.
 * `name` tells apart what has a width of its own; all studios share one.
 */
export default function StudioDivider({ name = "studio" }) {
  const lineRef = useRef(null), dragRef = useRef(null);
  const [share, setShare] = useState(() => loadStudioShare(name));
  const [shown, setShown] = useState(null); // what is really on screen, for screen readers and the arrow keys
  const [dragging, setDragging] = useState(false);
  const row = () => lineRef.current.parentElement.getBoundingClientRect();
  const measure = () => { const box = row(); return ((lineRef.current.getBoundingClientRect().left - box.left) / Math.max(1, box.width)) * 100; };

  useLayoutEffect(() => {
    const style = lineRef.current.parentElement.style;
    if (share == null) style.removeProperty("--studio-left"); else style.setProperty("--studio-left", `${share}%`);
    setShown(Math.round(measure()));
  }, [share]);

  const keep = (next) => { setShare(next); saveStudioShare(name, next); };
  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault(); // no text selection, and the caret stays in the editor
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, from: measure(), width: Math.max(1, row().width), last: null };
    setDragging(true);
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || (drag.last == null && Math.abs(event.clientX - drag.x) < 3)) return; // a click is not a drag
    drag.last = clampStudioShare(drag.from + ((event.clientX - drag.x) / drag.width) * 100);
    setShare(drag.last);
  };
  const onDragEnd = () => {
    // Kept as it is on screen: the narrowest sides are set in px by the stylesheet.
    if (dragRef.current?.last != null) keep(clampStudioShare(measure()));
    dragRef.current = null;
    setDragging(false);
  };
  const onKeyDown = (event) => {
    const step = event.shiftKey ? 8 : 2;
    const next = { ArrowLeft: measure() - step, ArrowRight: measure() + step, Home: STUDIO_LEFT_MIN, End: STUDIO_LEFT_MAX }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    keep(clampStudioShare(next));
  };

  return (
    <div
      ref={lineRef} className={`devops-divider${dragging ? " is-dragging" : ""}`} data-testid="studio-divider"
      role="separator" aria-orientation="vertical" aria-label="Resize the editor" title="Drag to resize, double-click to reset"
      aria-valuemin={STUDIO_LEFT_MIN} aria-valuemax={STUDIO_LEFT_MAX} aria-valuenow={shown ?? undefined} tabIndex={0}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onLostPointerCapture={onDragEnd}
      onDoubleClick={() => keep(null)} onKeyDown={onKeyDown}
    />
  );
}

import { useEffect, useRef, useState } from "react";
import { getFrameLabel, moveFrame } from "./frameModel.js";
import { useFramePictures } from "./framePictures.js";
import { hasSlideSteps } from "./slideParts.js";

/**
 * The slides of a canvas under its tab, as large pictures. A click goes to the frame, dragging one (or Alt + Up / Down)
 * changes the order. The small stairs on a slide show it step by step when presenting.
 */
export default function FrameSlides({ apiRef, isDarkTheme, frames, index, onPick, onReorder, onToggleSteps, onDropped }) {
  const listRef = useRef(null);
  const pressRef = useRef(null); // { id, y, order } from the press on
  const draggedRef = useRef(false);
  const [drag, setDrag] = useState(null); // { id, order } while a slide is being moved
  const pictures = useFramePictures(apiRef, frames, isDarkTheme);
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const ids = frames.map((frame) => frame.id);
  const rows = drag && drag.order.length === ids.length && drag.order.every((id) => byId.has(id)) ? drag.order : ids;
  const currentId = frames[index]?.id;
  const slides = () => [...(listRef.current?.querySelectorAll(".sk-slides-slide") || [])];

  useEffect(() => {
    slides()[Math.max(0, index)]?.focus();
    // Only when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The slide that was just added or gone to is in view.
  useEffect(() => { listRef.current?.children[Math.max(0, index)]?.scrollIntoView({ block: "nearest" }); }, [index, frames.length]);

  const onKeyDown = (event, id) => {
    const at = rows.indexOf(id);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.altKey) { slides()[Math.max(0, Math.min(rows.length - 1, to))]?.focus(); return; }
    const next = moveFrame(ids, id, to);
    if (onReorder && next.join() !== ids.join()) onReorder(next);
  };

  const onPointerDown = (event, id) => {
    draggedRef.current = false;
    if (event.button || !onReorder) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pressRef.current = { id, y: event.clientY, order: ids };
  };
  const onPointerMove = (event) => {
    const press = pressRef.current;
    const list = listRef.current;
    if (!press || !list || (!draggedRef.current && Math.abs(event.clientY - press.y) < 6)) return;
    draggedRef.current = true;
    const box = list.getBoundingClientRect();
    if (event.clientY < box.top + 24) list.scrollTop -= 10;
    else if (event.clientY > box.bottom - 24) list.scrollTop += 10;
    press.order = moveFrame(press.order, press.id, Math.floor((event.clientY - box.top + list.scrollTop) / (list.scrollHeight / press.order.length)));
    setDrag({ id: press.id, order: press.order });
  };
  const onPointerUp = (event) => {
    const press = pressRef.current;
    pressRef.current = null;
    setDrag(null);
    if (event.type === "pointerup" && press && draggedRef.current && press.order.join() !== ids.join()) { onReorder(press.order); onDropped?.(); }
  };

  return (
    <ol ref={listRef} className="sk-slides-list" aria-label="Slides">
      {rows.map((id, i) => {
        const label = getFrameLabel(byId.get(id), i);
        return (
          <li key={id} className={`${id === currentId ? "is-current" : ""}${drag?.id === id ? " is-moving" : ""}`}>
            <span className="sk-slides-number" aria-hidden="true">{i + 1}</span>
            <button
              type="button"
              className="sk-slides-slide"
              aria-current={id === currentId || undefined}
              aria-label={`Slide ${i + 1}: ${label}`}
              title={onReorder ? `${label} (drag to change the order)` : label}
              onClick={() => { if (!draggedRef.current) onPick(byId.get(id)); }}
              onKeyDown={(event) => onKeyDown(event, id)}
              onPointerDown={(event) => onPointerDown(event, id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            >
              <span className="sk-slides-picture">{pictures[id] && <img src={pictures[id]} alt="" draggable={false} />}</span>
              <span className="sk-slides-name">{label}</span>
            </button>
            {(onToggleSteps || hasSlideSteps(byId.get(id))) && (
              <button
                type="button"
                className="sk-slides-steps"
                aria-pressed={hasSlideSteps(byId.get(id))}
                aria-label={`Show ${label} step by step`}
                title={hasSlideSteps(byId.get(id)) ? "Shown step by step. Click to show it at once" : "Show step by step when presenting"}
                disabled={!onToggleSteps}
                onClick={() => { onToggleSteps(byId.get(id), label); onDropped?.(); }}
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 20h6v-5.5h6V9h6V3.5" /></svg>
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

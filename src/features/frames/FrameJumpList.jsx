import { useEffect, useRef, useState } from "react";
import { getFrameLabel, moveFrame } from "./frameModel.js";
import { useFramePictures } from "./framePictures.js";

/**
 * Glass list of frames with their pictures, in the order they are presented. Arrow keys / Home / End move focus, Enter jumps. The grip of a
 * row changes the order: drag it, or press Up / Down on it.
 */
export default function FrameJumpList({ apiRef, isDarkTheme, title, frames, index, onPick, onReorder, onDropped, children }) {
  const listRef = useRef(null);
  const pictures = useFramePictures(apiRef, frames, isDarkTheme);
  const [drag, setDrag] = useState(null); // { id, order } while a row is being moved
  const dragRef = useRef(null);
  const refocus = useRef("");
  const byId = new Map(frames.map((frame) => [frame.id, frame]));
  const ids = frames.map((frame) => frame.id);
  const rows = drag?.order.every((id) => byId.has(id)) && drag.order.length === ids.length ? drag.order : ids;
  const currentId = frames[index]?.id;

  useEffect(() => {
    // Focus the current frame once, when the popover opens.
    listRef.current?.querySelectorAll("button[role='option']")[Math.max(0, index)]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A row moved with the keyboard takes its focus along.
  const orderKey = ids.join();
  useEffect(() => {
    if (!refocus.current) return;
    [...(listRef.current?.querySelectorAll(".sk-frame-jump-grip") || [])].find((grip) => grip.dataset.frame === refocus.current)?.focus();
    refocus.current = "";
  }, [orderKey]);

  const onKeyDown = (event) => {
    const options = [...(listRef.current?.querySelectorAll("button[role='option']") || [])];
    const at = options.indexOf(document.activeElement);
    const move = (to) => { event.preventDefault(); options[Math.max(0, Math.min(options.length - 1, to))]?.focus(); };
    if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(options.length - 1);
  };

  const onGripKeyDown = (event, id) => {
    const delta = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    const next = moveFrame(ids, id, ids.indexOf(id) + delta);
    if (next.join() === ids.join()) return;
    refocus.current = id;
    onReorder(next);
  };

  const show = (next) => { dragRef.current = next; setDrag(next); };
  const onGripDown = (event, id) => {
    if (event.button) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    show({ id, order: ids });
  };
  const onGripMove = (event) => {
    const active = dragRef.current;
    const list = listRef.current;
    if (!active || !list) return;
    const box = list.getBoundingClientRect();
    // Near an edge of a long list, scroll on.
    if (event.clientY < box.top + 16) list.scrollTop -= 8;
    else if (event.clientY > box.bottom - 16) list.scrollTop += 8;
    const rowHeight = list.scrollHeight / active.order.length;
    const order = moveFrame(active.order, active.id, Math.floor((event.clientY - box.top + list.scrollTop) / rowHeight));
    if (order.join() !== active.order.join()) show({ id: active.id, order });
  };
  const onGripUp = () => {
    const active = dragRef.current;
    show(null);
    if (active && active.order.join() !== ids.join()) { onReorder(active.order); onDropped?.(); }
  };

  return (
    <div className="sk-frame-jump" data-testid="frame-jump">
      <div className="sk-frame-jump-title">{title}</div>
      <ul ref={listRef} className="sk-frame-jump-list" role="listbox" aria-label="Frames" onKeyDown={onKeyDown}>
        {rows.map((id, i) => {
          const label = getFrameLabel(byId.get(id), i);
          return (
            <li key={id} role="none" className={drag?.id === id ? "is-moving" : undefined}>
              {onReorder && frames.length > 1 && (
                <button
                  type="button"
                  className="sk-frame-jump-grip"
                  data-frame={id}
                  aria-label={`Move ${label}, slide ${i + 1} of ${rows.length}`}
                  title="Drag to change the order"
                  onKeyDown={(event) => onGripKeyDown(event, id)}
                  onPointerDown={(event) => onGripDown(event, id)}
                  onPointerMove={onGripMove}
                  onPointerUp={onGripUp}
                  onPointerCancel={() => show(null)}
                >
                  <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><path d="M8 5h3v3H8zm5 0h3v3h-3zM8 10.5h3v3H8zm5 0h3v3h-3zM8 16h3v3H8zm5 0h3v3h-3z" /></svg>
                </button>
              )}
              <button
                type="button"
                role="option"
                aria-selected={id === currentId}
                className={`sk-frame-jump-option${id === currentId ? " is-current" : ""}`}
                onClick={() => onPick(byId.get(id))}
              >
                <span className="sk-frame-jump-index">{String(i + 1).padStart(2, "0")}</span>
                <span className="sk-frame-jump-picture">{pictures[id] && <img src={pictures[id]} alt="" draggable={false} />}</span>
                <span className="sk-frame-jump-name">{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {children}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { isDialogOpen } from "../hud/openDialog.js";
import { SAVE_EVENT } from "./saveWhere.js";

/**
 * Ctrl/Cmd+S: every place this tab can be saved, the one it is in already first in line for Enter. Pressing Ctrl/Cmd+S
 * again picks that one too. `places` are { id, label, hint, icon, state, current, run }.
 */
export default function SaveWhere({ isDarkTheme, name, places, blocked, onBlocked }) {
  const [open, setOpen] = useState(false);
  const listRef = useRef(null);
  const now = useRef(null);
  now.current = { open, blocked, onBlocked };
  useEffect(() => {
    const onSave = () => {
      if (now.current.open) { const list = listRef.current; (list?.contains(document.activeElement) ? document.activeElement : list?.querySelector("[data-first]"))?.click(); return; }
      if (now.current.blocked) { now.current.onBlocked?.(); return; }
      if (!isDialogOpen()) setOpen(true); // something else is being asked
    };
    window.addEventListener(SAVE_EVENT, onSave);
    return () => window.removeEventListener(SAVE_EVENT, onSave);
  }, []);
  useLayoutEffect(() => (open ? closeOnEscape(() => setOpen(false)) : undefined), [open]);
  if (!open) return null;
  const first = (places.find((place) => place.current) || places[0]).id;
  const move = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const rows = [...listRef.current.querySelectorAll("button")];
    rows[(rows.indexOf(document.activeElement) + step + rows.length) % rows.length].focus();
  };
  return createPortal(
    <div className={`canvas-tab-close-backdrop${isDarkTheme ? " theme-dark" : ""}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="canvas-tab-close-dialog save-where" role="dialog" aria-modal="true" aria-labelledby="save-where-title">
        <button type="button" className="canvas-tab-close-dismiss" aria-label="Cancel" onClick={() => setOpen(false)}>×</button>
        <h2 id="save-where-title" title={name}>Save {name}</h2>
        <div className="canvas-tab-close-choices" ref={listRef} onKeyDown={move}>
          {places.map(({ id, label, hint, icon, state, run }) => (
            <button key={id} type="button" className="canvas-tab-close-choice" data-first={id === first || undefined} autoFocus={id === first} onClick={() => { setOpen(false); run(); }}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
              <span className="save-where-text">{label}<small>{hint}</small></span>
              {state && <span className="save-where-state">{state}</span>}
            </button>
          ))}
        </div>
      </section>
    </div>,
    document.body,
  );
}

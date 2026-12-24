import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";

/**
 * A button in a studio with a list below it. `children` is what the button shows, `label` names the list, `items` are
 * `{ id, name, note, title, icon }` and `onPick(id)` gets the chosen one. With `checked` on the items the list is a choice
 * that stays: the current one has a tick.
 */
export default function StudioMenu({ items, label, className = "", title, disabled = false, onPick, children }) {
  const [place, setPlace] = useState(null); // where the list is, null when it is closed
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const open = Boolean(place);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setPlace(null);
    const outside = (event) => { if (!listRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) close(); };
    const moved = (event) => { if (event.target.contains?.(buttonRef.current)) close(); }; // the button moved away from its list
    const escape = closeOnEscape(() => { close(); buttonRef.current?.focus(); });
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", moved, true);
    (listRef.current?.querySelector('[aria-checked="true"]') || listRef.current?.querySelector("button"))?.focus();
    return () => {
      escape();
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open]);

  const toggle = () => {
    if (open) { setPlace(null); return; }
    const box = buttonRef.current.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 16);
    setPlace({ width, left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)), top: box.bottom + 6, maxHeight: Math.max(140, Math.min(320, window.innerHeight - box.bottom - 14)) });
  };
  const move = (event) => {
    const buttons = [...listRef.current.querySelectorAll("button")];
    const at = buttons.indexOf(document.activeElement);
    const next = { ArrowDown: (at + 1) % buttons.length, ArrowUp: (at - 1 + buttons.length) % buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
    if (event.key === "Tab") setPlace(null);
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
  };

  return <>
    <button ref={buttonRef} type="button" className={className} disabled={disabled} onClick={toggle} aria-haspopup="menu" aria-expanded={open} title={title}>
      {children} <svg className="devops-menu-arrow" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open && createPortal(<div ref={listRef} className="devops-menu" role="menu" aria-label={label} style={place} onKeyDown={move}>
      {items.map((item) => <button key={item.id} type="button" role={item.checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={item.checked} title={item.title} onClick={() => { setPlace(null); buttonRef.current?.focus(); onPick(item.id); }}>
        {item.checked !== undefined && <svg className="devops-menu-tick" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">{item.checked && <path d="m2 6.500 2.700 2.700L10 3.500" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" />}</svg>}
        {item.icon}<span>{item.name}</span>{item.note && <small>{item.note}</small>}
      </button>)}
    </div>, buttonRef.current.closest(".docker-studio, .k8s-studio"))}
  </>;
}

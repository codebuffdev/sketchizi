import { useEffect, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";

const PATHS = {
  files: "M3 6h6l2 2.5h10V19H3z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4 2.8 19.5h18.4zM12 10v4M12 16.8v.1",
  cloud: "M7 18H6a4 4 0 1 1 .8-7.9A6 6 0 0 1 18.5 9 4.5 4.5 0 0 1 18 18z",
  search: "M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0M16.5 16.5 21 21",
  spark: "M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z",
  people: "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3 2.7 3 5.5",
  picture: "M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 17M15 9v.1",
  undo: "M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-1",
  redo: "M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10h1",
  minus: "M6 12h12",
  plus: "M12 5v14M5 12h14",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  view: "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  focus: "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2",
  layers: "M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
};

export function BarIcon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** A button of the bars with a small panel. Outside clicks and Escape close it; `children` gets the function that closes it. */
export function BarPopover({ name, label, className = "", panelClassName = "", panelLabel, button, onOpen, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const forget = closeOnEscape(() => { setOpen(false); rootRef.current?.querySelector("button")?.focus(); });
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); forget(); };
  }, [open]);
  return (
    <div className={`ob-pop ${className}`} ref={rootRef}>
      <button type="button" className={`ob-button ob-${name}${open ? " is-open" : ""}`} aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{button}</button>
      {open && <div className={`ob-panel ${panelClassName}`} role="dialog" aria-label={panelLabel || label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

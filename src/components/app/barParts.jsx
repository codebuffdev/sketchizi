import { ICON_LIBRARY_MARK } from "../../features/icon-library/iconLibraryMark.js";
import useOnePanel from "../../features/navigation/onePanel.js";
import { useEffect, useRef, useState } from "react";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";

const PATHS = {
  files: "M3 6h6l2 2.5h10V19H3z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  alert: "M12 4 2.8 19.5h18.4zM12 10v4M12 16.8v.1",
  cloud: "M7 18H6a4 4 0 1 1 .8-7.9A6 6 0 0 1 18.5 9 4.5 4.5 0 0 1 18 18z",
  database: "M4.5 6.5a7.5 3 0 1 0 15 0a7.5 3 0 1 0-15 0M4.5 6.5v11c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-11M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3",
  close: "M7 7l10 10M17 7 7 17",
  search: "M4 11a7 7 0 1 0 14 0a7 7 0 1 0-14 0M16.5 16.5 21 21",
  spark: "M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z",
  people: "M5.5 8a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3 2.7 3 5.5",
  picture: "M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 2.5-2.5L20 17M15 9v.1",
  undo: "M9 7 4 12l5 5M4 12h10a5 5 0 0 1 0 10h-1",
  redo: "M15 7l5 5-5 5M20 12H10a5 5 0 0 0 0 10h1",
  minus: "M6 12h12",
  plus: "M12 5v14M5 12h14",
  fit: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  map: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  view: "M4 7h10M18 7h2M4 17h2M10 17h10M14 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M6 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  focus: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0",
  layers: "M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  menu: "M4 7h16M4 12h16M4 17h16",
  down: "M7 10l5 5 5-5",
  notion: "M5 4h14v16H5zM9 16V8l6 8V8",
  browser: "M3 5h18v14H3zM3 9h18",
  clock: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 8v4l3 2",
  rename: "M4 20l1-4L16 5l3 3L8 19z",
  pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
  backup: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  templates: "M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z",
  library: ICON_LIBRARY_MARK,
  code: "M8 7 3 12l5 5M16 7l5 5-5 5",
  keys: "M3 7h18v11H3zM7 11h.01M11 11h.01M15 11h.01M8 14.5h8",
  help: "M9 9a3 3 0 1 1 4 2.8c-.8.4-1 .9-1 1.7M12 17h.01M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0",
  star: "M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z",
  float: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM12 12h6v4h-6z",
  open: "M8 16 16.5 7.5M9.5 7h7.5v7.5",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4",
  stopwatch: "M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0-15 0M12 9.5v4M10 3h4",
  cup: "M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10.5h1.5a2.3 2.3 0 0 1 0 4.6H16M8.5 3.5v2.5M12.5 3.5v2.5",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  tabs: "M3 8h18v11H3zM3 8V5h8v3",
  tabBar: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M9 5v5M15 5v5",
  tabButton: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 11l3 3 3-3",
  tabSide: "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 5v14M5.5 9h1M5.5 12h1",
  make: "M11 4l1.7 5.3L18 11l-5.3 1.7L11 18l-1.7-5.3L4 11l5.3-1.7zM19 4v4M17 6h4M19 17v3M17.5 18.5h3",
  spelling: "M3 14 7 4l4 10M4.5 10.5h5M12.5 17.5l3 3L21 14",
  slides: "M4 5h16v11H4zM12 16v4M8.5 20h7",
};

export function BarIcon({ name, size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

/** A button of the bars with a small panel. Outside clicks and Escape close it; `children` gets the function that closes it. A new `openOn` opens it. */
export function BarPopover({ name, label, className = "", panelClassName = "", panelLabel, title, button, onOpen, openOn = null, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useOnePanel(name, open, () => setOpen(false));
  const seen = useRef(openOn);
  useEffect(() => { if (openOn && openOn !== seen.current) setOpen(true); seen.current = openOn; }, [openOn]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const forget = closeOnEscape(() => { setOpen(false); rootRef.current?.querySelector("button")?.focus(); });
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("pointerdown", outside, true); forget(); };
  }, [open]);
  return (
    <div className={`ob-pop ${className}`} ref={rootRef}>
      <button type="button" className={`ob-button ob-${name}${open ? " is-open" : ""}`} aria-label={label} title={title} aria-haspopup="dialog" aria-expanded={open} onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>{button}</button>
      {open && <div className={`ob-panel ${panelClassName}`} role="dialog" aria-label={panelLabel || label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

/** A square button of the view bar. */
export function BarButton({ label, icon, ...rest }) {
  return <button type="button" className="ob-button ob-icon" aria-label={label} title={label} {...rest}><BarIcon name={icon} /></button>;
}

/** The parts of a panel: a small heading, one choice out of a few, a switch with a line that says what it does. */
export const PanelHead = ({ children }) => <h3 className="ob-head">{children}</h3>;

/** With `icons` (id -> icon) the choices are small pictures, and their names show on pointing at them. */
export function Segment({ label, value, options, onChange, disabled, icons }) {
  return (
    <div className={`ob-seg${icons ? " is-icons" : ""}`} role="group" aria-label={label}>
      {options.map(([id, text]) => <button key={id} type="button" disabled={disabled} aria-pressed={value === id} onClick={() => onChange(id)} {...(icons ? { "aria-label": text, title: text } : {})}>{icons ? <BarIcon name={icons[id]} size={16} /> : text}</button>)}
    </div>
  );
}

export function SwitchRow({ label, note, on, onChange, name, icon }) {
  return (
    <button type="button" className="ob-switch" role="switch" aria-checked={Boolean(on)} aria-label={name} onClick={() => onChange(!on)}>
      {icon && <BarIcon name={icon} />}<span>{label}{note && <small>{note}</small>}</span><i aria-hidden="true" />
    </button>
  );
}

export function PanelRow({ icon, label, note, hint, isKey, onClick, danger, ...rest }) {
  const Tag = rest.href ? "a" : "button";
  return (
    <Tag {...(rest.href ? {} : { type: "button" })} className={`ob-row${danger ? " is-danger" : ""}`} onClick={onClick} {...rest}>
      {icon && <BarIcon name={icon} />}<span>{label}{note && <small>{note}</small>}</span>{hint && <kbd className={isKey ? "is-key" : undefined}>{hint}</kbd>}
    </Tag>
  );
}

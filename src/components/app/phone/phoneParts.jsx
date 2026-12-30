import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../../../features/hud/popoverEscape.js";
import { useAppearance } from "../../../features/navigation/appearanceContext.js";
import { DockIcon } from "../primaryDockIcons.jsx";
import { BarIcon } from "../barParts.jsx";

/** What phones have below 768px (see useOneBar.js): sheets from the bottom, one row of tools, two small boxes above it. */

const PATHS = {
  back: "M15 5l-7 7 7 7", dots: "M5 12h.01M12 12h.01M19 12h.01", close: "M6 6l12 12M18 6 6 18", next: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14", home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z", tasks: "M4 5h6v6H4zM4 15h6v4H4zM14 7h6M14 17h6", you: "M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M4 20.5c0-4.5 3.5-6.5 8-6.5s8 2 8 6.5",
  draw: "M4 20c4 0 3-5 7-5s3 4 6 4 3-3 3-3M5 13 15 3l4 4L9 17l-5 1z", play: "M7 5l12 7-12 7z", stop: "M7 7h10v10H7z", send: "M5 12h14M13 6l6 6-6 6",
};
export function PhIcon({ name, size = 22 }) {
  if (!PATHS[name]) return <BarIcon name={name} size={size} />;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "dots" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
export const PathIcon = ({ d, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

/** A panel that comes up from the bottom edge. The backdrop, the × and Escape close it, and the focus goes back to where it was. */
export function PhoneSheet({ title, label = title, onClose, tall = false, className = "", children, foot = null }) {
  const { isDarkTheme } = useAppearance() || {};
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    const forget = closeOnEscape(() => closeRef.current());
    return () => { forget(); if (before?.isConnected && !before.matches?.("textarea, input")) before.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className={`ph ph-over${isDarkTheme ? " is-dark" : ""}`} onPointerDown={(event) => { if (event.target === event.currentTarget) { event.preventDefault(); onClose(); } }}>
      <section ref={ref} className={`ph-sheet${tall ? " is-tall" : ""} ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <header className="ph-sheet-head"><h2>{title}</h2><button type="button" className="ph-icon" aria-label="Close" onClick={onClose}><PhIcon name="close" /></button></header>
        <div className="ph-sheet-body">{children}</div>
        {foot && <div className="ph-sheet-foot">{foot}</div>}
      </section>
    </div>,
    document.querySelector(".app") || document.body, // the app's own colours and styles apply there
  );
}

export function PhoneRow({ icon, path, art, label, note, hint, danger, hot, onClick, children, ...rest }) {
  const Tag = rest.href ? "a" : "button";
  return (
    <div className={`ph-row${hot ? " is-hot" : ""}${danger ? " is-danger" : ""}`}>
      <Tag {...(rest.href ? {} : { type: "button" })} onClick={onClick} {...rest}>
        {path ? <PathIcon d={path} /> : icon ? <PhIcon name={icon} /> : art}<span>{label}{note && <small>{note}</small>}</span>{hint && <em>{hint}</em>}
      </Tag>
      {children}
    </div>
  );
}

export function PhoneSegment({ label, value, options, onChange, className = "" }) {
  return (
    <div className={`ph-seg ${className}`} role="group" aria-label={label}>
      {options.map(([id, text]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{text}</button>)}
    </div>
  );
}

export function PhoneSwitch({ label, note, on, onChange }) {
  return <button type="button" className="ph-switch" role="switch" aria-checked={Boolean(on)} aria-label={label} onClick={() => onChange(!on)}><span>{label}{note && <small>{note}</small>}</span><i aria-hidden="true" /></button>;
}

const toolIcon = (icon, size) => (typeof icon === "string" ? (PATHS[icon] ? <PhIcon name={icon} size={size} /> : <DockIcon name={icon} size={size} />) : icon);

/** The row at the bottom edge. `tools`: { id, label, icon, on, gold, disabled, run }. */
export function PhoneTools({ label, tools, children }) {
  return (
    <nav className="ph ph-tools" aria-label={label}>
      {children || tools.filter(Boolean).map((tool) => (
        <button key={tool.id} type="button" className={`ph-tool${tool.gold ? " is-gold" : ""}`} data-tool={tool.id} aria-label={tool.label && tool.name && !tool.name.startsWith(tool.label) ? `${tool.label}, ${tool.name}` : tool.name} aria-pressed={tool.on} aria-haspopup={tool.sheet ? "dialog" : undefined} disabled={tool.disabled}
          onMouseDown={(event) => event.preventDefault()} onClick={(event) => tool.run(event)}>
          {toolIcon(tool.icon, 23)}<span>{tool.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Above the tools: undo and redo on the left, "show everything" on the right. */
export function PhoneCorners({ onUndo, onRedo, onFit, canEdit = true }) {
  return <>
    {canEdit && <div className="ph ph-corner is-left" role="toolbar" aria-label="Undo and redo">
      <button type="button" aria-label="Undo" disabled={!onUndo} onClick={onUndo || undefined}><PhIcon name="undo" size={21} /></button>
      <button type="button" aria-label="Redo" disabled={!onRedo} onClick={onRedo || undefined}><PhIcon name="redo" size={21} /></button>
    </div>}
    {onFit && <div className="ph ph-corner is-right"><button type="button" aria-label="Fit drawing to window" onClick={onFit}><PhIcon name="fit" size={21} /></button></div>}
  </>;
}

/** Square buttons, three in a row: { id, label, icon, name, disabled, run }. */
export function PhoneTiles({ label, items, onPick }) {
  return (
    <div className="ph-tiles" role="group" aria-label={label}>
      {items.map((item) => <button key={item.id} type="button" className="ph-tile" aria-label={item.name} disabled={item.disabled} onClick={(event) => onPick(item, event)}>{toolIcon(item.icon, 28)}<span>{item.label}</span></button>)}
    </div>
  );
}

/** Asks inside a sheet before something goes. */
export function PhoneAsk({ question, note, keep = "Keep it", go, onGo, onKeep }) {
  return (
    <div className="ph-ask" role="alertdialog" aria-label={question}>
      <strong>{question}</strong><p>{note}</p>
      <div><button type="button" className="ph-plain" onClick={onKeep}>{keep}</button><button type="button" className="ph-plain is-danger" onClick={onGo}>{go}</button></div>
    </div>
  );
}

/** One sheet at a time: `[open, setOpen]` by name. */
export const useSheet = () => { const [sheet, setSheet] = useState(null); return [sheet, setSheet, () => setSheet(null)]; };

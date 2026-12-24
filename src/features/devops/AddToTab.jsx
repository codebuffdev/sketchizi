import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { closeOnEscape } from "../hud/popoverEscape.js";

/**
 * Puts a diagram on one of the open tabs. `tabs` are the tabs that can take one (`{ id, name, active, updates }`, the open
 * one first); `updates` when the tab already holds a diagram that would be replaced. One tab is one button, more are a
 * list to choose from. `onPick(id)` gets the chosen tab.
 */
export default function AddToTab({ tabs = [], className = "", disabled = false, onPick }) {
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
    listRef.current?.querySelector("button")?.focus();
    return () => {
      escape();
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open]);

  if (!tabs.length) return null;
  const about = (tab) => (tab.updates ? `Replace the Kubernetes diagram on “${tab.name}”` : `Put the diagram on “${tab.name}”, beside what is already there`);
  if (tabs.length === 1) {
    const [tab] = tabs;
    return <button type="button" className={`${className} devops-add-here`} disabled={disabled} onClick={() => onPick(tab.id)} title={about(tab)}>{tab.updates ? "Update" : "Add to"} <span>{tab.name}</span></button>;
  }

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
    <button ref={buttonRef} type="button" className={`${className} devops-add-here`} disabled={disabled} onClick={toggle} aria-haspopup="menu" aria-expanded={open} title="Put the diagram on one of your open tabs">
      Add to tab <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {open && createPortal(<div ref={listRef} className="devops-tab-list" role="menu" aria-label="Add the diagram to" style={place} onKeyDown={move}>
      {tabs.map((tab) => <button key={tab.id} type="button" role="menuitem" title={about(tab)} onClick={() => { setPlace(null); onPick(tab.id); }}>
        <span>{tab.name}</span>{(tab.updates || tab.active) && <small>{tab.updates ? "Update" : "Open now"}</small>}
      </button>)}
    </div>, buttonRef.current.closest(".docker-studio, .k8s-studio"))}
  </>;
}

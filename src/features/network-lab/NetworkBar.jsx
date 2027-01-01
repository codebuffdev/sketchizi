import { useEffect, useState } from "react";
import NetIcon from "./NetworkIcons.jsx";

/** What is wrong, one sentence at a time, with the button that solves it. */
export function NetworkAdvice({ items, onFix, onShow, onSetUp, onHide }) {
  const [index, setIndex] = useState(0);
  const first = items[0].text;
  useEffect(() => setIndex(0), [first, items.length]);
  const at = Math.min(index, items.length - 1), item = items[at];
  return (
    <div className={`nl-row-bar nl-advice is-${item.tone}`} role="status" aria-live="polite">
      <p>{item.text}</p>
      {item.setup ? <button type="button" className="nl-btn is-main" title="Fill in addresses, routes, DHCP and NAT where they are missing" onClick={onSetUp}>Set it up for me</button>
        : item.fix ? <button type="button" className="nl-btn is-main" onClick={() => onFix(item.fix)}>{item.fix.label}</button>
          : <button type="button" className="nl-btn" onClick={() => onShow(item.problem)}>Show me</button>}
      {items.length > 1 && <button type="button" className="nl-next" title="Show the next one" aria-label={`${at + 1} of ${items.length}, show the next one`} onClick={() => setIndex((at + 1) % items.length)}>{at + 1} of {items.length}</button>}
      <button type="button" className="nl-icon-btn" aria-label="Hide this" title="Hide this. Tools → All problems brings it back." onClick={onHide}><NetIcon name="close" size={14} /></button>
    </div>
  );
}

/** The selected machine, machines or cable: what it is and what one does with it most. */
export function SelectionBar({ icon, kind, name, views, onDuplicate, onRemove }) {
  return (
    <div className="nl-row-bar nl-chosen" role="toolbar" aria-label="Selected">
      <strong className={`is-${kind}`}>{icon && <NetIcon name={icon} size={18} />}<span>{name}</span></strong>
      {views.length > 0 && <hr />}
      {views.map((view) => <button key={view.name} type="button" className={view.on ? "is-on" : ""} title={view.name} aria-pressed={view.on} onClick={view.run}><NetIcon name={view.icon} size={16} /><span className="dock-word">{view.name}</span></button>)}
      <hr />
      {onDuplicate && <button type="button" className="nl-icon-btn" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={onDuplicate}><NetIcon name="copy" size={16} /></button>}
      <button type="button" className="nl-icon-btn" aria-label="Delete" title="Delete (Del)" onClick={(event) => { if (event.detail < 2) onRemove(); /* not the second half of a double click on its neighbour */ }}><NetIcon name="trash" size={16} /></button>
    </div>
  );
}

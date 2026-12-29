import { useCallback, useEffect, useRef, useState } from "react";
import { useDismiss } from "../system-design/useDismiss.js";
import { EXAMPLES } from "./networkExamples.js";
import NetIcon from "./NetworkIcons.jsx";
import { NetworkPreview } from "./NetworkStart.jsx";

/** The bar at the top: Examples, Test connection, and Tools with everything else. */
export default function NetworkBar({ empty, testing, onTest, onExample, tools }) {
  const [menu, setMenu] = useState(null); // "examples" | "tools" | null
  const ref = useRef(null);
  const close = useCallback(() => setMenu(null), []);
  useDismiss(ref, Boolean(menu), close);
  const run = (action) => { close(); action(); };
  const opener = (name, icon, label) => <button type="button" className={menu === name ? "is-on" : ""} aria-haspopup="menu" aria-expanded={menu === name} onClick={() => setMenu(menu === name ? null : name)}><NetIcon name={icon} size={17} /><span>{label}</span></button>;
  return (
    <div ref={ref} className="nl-bar" role="toolbar" aria-label="Network">
      {opener("examples", "examples", "Examples")}
      <hr />
      <button type="button" className={testing ? "is-on" : ""} aria-pressed={testing} disabled={empty} title="Send a ping, or open a web page (P)" onClick={() => run(onTest)}><NetIcon name={testing ? "close" : "ping"} size={17} /><span>{testing ? "Stop testing" : "Test connection"}</span></button>
      <hr />
      {opener("tools", "tools", "Tools")}
      {menu === "examples" && (
        <div className="nl-menu is-examples" role="menu" aria-label="Examples">
          {!empty && <p>An example takes the place of what is here. Undo brings it back.</p>}
          {EXAMPLES.map((example) => <button key={example.id} type="button" role="menuitem" onClick={() => run(() => onExample(example))}><NetworkPreview example={example} /><span><strong>{example.name}</strong><small>{example.about}</small></span></button>)}
        </div>
      )}
      {menu === "tools" && (
        <div className="nl-menu is-tools" role="menu" aria-label="Tools">
          {tools.map((tool, index) => (tool ? <button key={tool.name} type="button" role={tool.on === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={tool.on} disabled={tool.disabled} title={tool.title} onClick={() => run(tool.run)}><NetIcon name={tool.icon} size={17} /><span>{tool.name}</span>{tool.on !== undefined && <b>{tool.on ? "on" : "off"}</b>}{tool.count > 0 && <b className={tool.serious ? "is-bad" : ""}>{tool.count}</b>}</button> : <hr key={`line-${index}`} />))}
        </div>
      )}
    </div>
  );
}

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
      {views.map((view) => <button key={view.name} type="button" className={view.on ? "is-on" : ""} aria-pressed={view.on} onClick={view.run}><NetIcon name={view.icon} size={16} /><span>{view.name}</span></button>)}
      <hr />
      {onDuplicate && <button type="button" className="nl-icon-btn" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={onDuplicate}><NetIcon name="copy" size={16} /></button>}
      <button type="button" className="nl-icon-btn" aria-label="Delete" title="Delete (Del)" onClick={(event) => { if (event.detail < 2) onRemove(); /* not the second half of a double click on its neighbour */ }}><NetIcon name="trash" size={16} /></button>
    </div>
  );
}

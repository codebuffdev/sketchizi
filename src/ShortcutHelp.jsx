import { Fragment, useMemo, useRef, useState } from "react";
import { BarIcon } from "./components/app/barParts.jsx";
import { keysOf } from "./features/commands/keyNames.js";
import { isMacPlatform } from "./features/commands/platformShortcut.js";
import { everyTool, findShortcuts, shortcutColumns } from "./features/commands/shortcutList.js";
import { useModalFocus } from "./features/thinking/useModalFocus.js";
import "./styles/shortcut-help.css";

/** In a tab of the browser some keys never reach a page. */
const inBrowserTab = () => Boolean(window.matchMedia?.("(display-mode: browser)").matches);

function Group({ title, rows, note, mac }) {
  return (
    <section className="keys-group" aria-label={title}>
      <h3>{title}</h3>
      {note && <p>{note}</p>}
      <dl>
        {rows.map(({ name, combos, join = "or" }) => (
          <div key={name + combos[0]} className="keys-row">
            <dt>{name}</dt>
            <dd>{combos.map((combo, index) => (
              <Fragment key={index}>{index > 0 && <span>{join}</span>}{keysOf(combo, mac).map((key) => <kbd key={key}>{key}</kbd>)}</Fragment>
            ))}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ShortcutWindow({ onClose }) {
  const mac = useMemo(() => isMacPlatform(), []);
  const [query, setQuery] = useState("");
  const rootRef = useRef(null);
  useModalFocus(rootRef, onClose);
  const columns = shortcutColumns(mac).map((groups) => findShortcuts(groups, query, mac)).filter((groups) => groups.length);
  const every = findShortcuts([everyTool()], query, mac)[0];
  const tabNote = inBrowserTab() ? `The browser keeps ${keysOf("Control+Tab", mac).join(" ")}, ${keysOf("Ctrl+W", mac).join(" ")} and ${keysOf("Ctrl+Shift+T", mac).join(" ")} for its own tabs. They work in the installed app.` : "";
  return (
    <div className="shortcut-overlay" role="presentation" onPointerDown={onClose}>
      <section ref={rootRef} className="shortcut-dialog" role="dialog" aria-modal="true" aria-labelledby="shortcut-title" onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <h2 id="shortcut-title">Keyboard shortcuts</h2>
          <label>
            <BarIcon name="search" size={17} />
            <input type="text" data-autofocus aria-label="Find a shortcut" placeholder="Find a shortcut" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <button type="button" onClick={onClose} aria-label="Close shortcuts" title="Close"><BarIcon name="close" size={20} /></button>
        </header>
        <div className="keys-body">
          {columns.length > 0 && <div className="keys-columns">
            {columns.map((groups) => <div key={groups[0].title}>{groups.map((group) => <Group key={group.title} {...group} note={group.inApp ? tabNote : ""} mac={mac} />)}</div>)}
          </div>}
          {every && <div className="keys-every"><Group {...every} mac={mac} /></div>}
          {!columns.length && !every && <p className="keys-none" role="status">No shortcut like that.</p>}
        </div>
      </section>
    </div>
  );
}

export default function ShortcutHelp({ open, onClose }) {
  return open ? <ShortcutWindow onClose={onClose} /> : null;
}

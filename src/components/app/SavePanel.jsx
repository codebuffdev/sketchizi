import { useState } from "react";
import { BarIcon, PanelHead, PanelRow } from "./barParts.jsx";
import { useDocumentSize } from "./useDocumentSize.js";

/**
 * Under the save state in the top bar: where the open tab is kept, and what belongs to the tab itself. `places` are the
 * other places a copy can go: { id, icon, label, note, name, state, disabled, run }.
 */
export default function SavePanel({ close, name, status, savedAt = 0, places, onRename, pin, history, measure, place = "", onSlides, onBackup, children }) {
  const [draft, setDraft] = useState(null);
  const size = useDocumentSize(measure);
  const done = () => { const next = draft?.trim(); setDraft(null); if (next && next !== name) onRename(next); };
  return <>
    <div className="ob-group ob-save-head">
      {draft === null ? (
        <div className="ob-save-name">
          <strong className="ob-title" title={name}>{name}</strong>
          {onRename && <button type="button" className="ob-save-rename" aria-label="Rename canvas" title="Rename" onClick={() => setDraft(name)}><BarIcon name="rename" size={16} /></button>}
        </div>
      ) : (
        <input autoFocus className="ob-input" aria-label="Canvas name" maxLength={120} value={draft} onFocus={(event) => event.currentTarget.select()} onChange={(event) => setDraft(event.target.value)} onBlur={done}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); done(); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setDraft(null); } }} />
      )}
      <p className="ob-save-line">{status}{savedAt > 0 && ` Last saved at ${new Date(savedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}.`}</p>
      {measure && <p className="ob-save-size"><span>Size</span><b>{size || "…"}</b></p>}
      {place && <p className="ob-save-size"><span>In this project</span><b>{place}</b></p>}
    </div>
    <div className="ob-group">
      <PanelHead>Keep a copy in</PanelHead>
      {places.map(({ id, icon, label, note, name: title, state, bad, disabled, run }) => (
        <button key={id} type="button" className="ob-row" aria-label={title} title={`${title}. ${note}`} disabled={disabled} onClick={() => { close(); run(); }}>
          <BarIcon name={icon} /><span>{label}</span>{state && <kbd className={bad ? "is-bad" : ""}>{state}</kbd>}
        </button>
      ))}
    </div>
    <div className="ob-group">
      {pin && <PanelRow icon="pin" label={pin.pinned ? "Unpin this tab" : "Pin this tab"} hint={pin.blocked ? pin.limit : ""} title={pin.blocked ? pin.message : "Pinned tabs stay first"} aria-disabled={pin.blocked || undefined} onClick={() => { if (!pin.blocked) { close(); pin.toggle(); } }} />}
      {onSlides && <PanelRow icon="slides" label="Slides" title="See the slides and change their order" onClick={() => { close(); onSlides(); }} />}
      {history}
      {onBackup && <PanelRow icon="backup" label="Recovery backup" aria-label="Download recovery backup" title="Everything in this tab as one file" onClick={() => { close(); onBackup(); }} />}
      {children}
    </div>
  </>;
}

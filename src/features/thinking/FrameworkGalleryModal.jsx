import { useRef, useState } from "react";
import { FRAMEWORKS, FRAMEWORK_CATEGORIES, categoryLabel, frameworksInCategory } from "./frameworksData.js";
import { FrameworkDiagram, FrameworkTile } from "./FrameworkVisuals.jsx";
import { useModalFocus } from "./useModalFocus.js";

/** Full gallery: category tabs, a mini diagram per framework and an "Add to Board" button. */
export default function FrameworkGalleryModal({ onClose, onAdd }) {
  const dialogRef = useRef(null);
  const [category, setCategory] = useState("all");
  useModalFocus(dialogRef, onClose);
  const tabs = [{ id: "all", label: "All" }, ...FRAMEWORK_CATEGORIES];
  const shown = frameworksInCategory(category);

  return (
    <div className="tb-modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="tb-modal tb-gallery" role="dialog" aria-modal="true" aria-labelledby="tb-gallery-title" tabIndex={-1}>
        <header className="tb-modal-head">
          <div>
            <h2 id="tb-gallery-title">Frameworks</h2>
            <p>Each one adds zones and starter cards to this board. Nothing is replaced.</p>
          </div>
          <button type="button" className="tb-icon-btn" aria-label="Close" onClick={onClose} data-autofocus>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div className="tb-gallery-tabs" role="tablist" aria-label="Framework categories">
          {tabs.map((tab) => {
            const count = frameworksInCategory(tab.id).length;
            return (
              <button key={tab.id} type="button" role="tab" aria-selected={category === tab.id} className={`tb-gallery-tab${category === tab.id ? " is-on" : ""}`} onClick={() => setCategory(tab.id)}>
                {tab.label} <b>({count})</b>
              </button>
            );
          })}
        </div>
        <ul className="tb-gallery-grid" aria-label={`${shown.length} frameworks`}>
          {shown.map((fw) => (
            <li key={fw.id} className="tb-gallery-card">
              <div className="tb-gallery-art"><FrameworkDiagram framework={fw} /></div>
              <div className="tb-gallery-meta">
                <span className="tb-gallery-cat">{categoryLabel(fw.category)}</span>
                {fw.recommended && <em className="tb-fw-badge">Recommended</em>}
              </div>
              <h3><FrameworkTile framework={fw} size={26} />{fw.title}</h3>
              <p>{fw.description}</p>
              <button type="button" className="tb-btn is-primary tb-gallery-add" onClick={() => onAdd(fw.id)} aria-label={`Add ${fw.title} to board`}>+ Add to Board</button>
            </li>
          ))}
        </ul>
        <footer className="tb-modal-foot"><span>{FRAMEWORKS.length} frameworks · placed in free space, clear of anything already on the board</span></footer>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buildPickerResults } from "../../features/links/linkPickerModel.js";

/** "Link to…" picker: search tabs and the parts inside them (headings, code blocks, shapes), or create a new tab. */
export default function LinkPicker({ open, tabs, mode = "link", onClose, onPick }) {
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  const { sections, flat } = useMemo(() => buildPickerResults(tabs, query, { canvasOnly: mode === "diagram" }), [tabs, query, mode]);

  useEffect(() => { if (open) { setQuery(""); setIndex(0); requestAnimationFrame(() => inputRef.current?.focus()); } }, [open]);
  useEffect(() => { setIndex(0); }, [query]);
  useEffect(() => { listRef.current?.querySelector("[data-active='true']")?.scrollIntoView({ block: "nearest" }); }, [index]);

  if (!open || typeof document === "undefined") return null;

  const onKeyDown = (event) => {
    if (event.key === "Escape") { event.preventDefault(); onClose(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setIndex((i) => Math.min(i + 1, flat.length - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (event.key === "Enter" && flat[index]) { event.preventDefault(); onPick(flat[index]); }
  };

  let row = -1;
  return createPortal(
    <div className="link-picker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="link-picker" role="dialog" aria-modal="true" aria-label="Link to" onKeyDown={onKeyDown}>
        <div className="link-picker-head">
          <span className="link-picker-title">{mode === "diagram" ? "Embed diagram…" : "Link to…"}</span>
          <input ref={inputRef} className="link-picker-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={mode === "diagram" ? "Search canvas tabs and frames" : "Search tabs, headings, code, shapes"} aria-label="Search link targets" />
          <span className="link-picker-esc">Esc to close</span>
        </div>
        <div className="link-picker-list" ref={listRef} role="listbox">
          {flat.length === 0 && <div className="link-picker-empty">Nothing to link to yet.</div>}
          {sections.map((section) => (
            <div key={section.title || "create"}>
              {section.title && <div className="link-picker-section">{section.title}</div>}
              {section.rows.map((r) => {
                row += 1;
                const mine = row;
                return (
                  <button key={r.id} type="button" role="option" aria-selected={mine === index} data-active={mine === index} className={`link-picker-row${r.action.type === "create" ? " is-create" : ""}`}
                    onMouseEnter={() => setIndex(mine)} onClick={() => onPick(r)}>
                    <span className="link-picker-label">{r.label}</span>
                    <span className="link-picker-hint">{r.hint}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

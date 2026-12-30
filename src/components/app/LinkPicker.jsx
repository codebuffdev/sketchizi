import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buildPickerResults } from "../../features/links/linkPickerModel.js";
import WorkspaceModeIcon, { getWorkspaceTabMode } from "../../features/workspace/WorkspaceModeIcon.jsx";

/* 16px line icons, one per kind of target. Keyed by the row's hint so the model stays UI-free. */
const ICON_PATHS = {
  Create: "M12 5v14M5 12h14",
  Frame: "M8 4v16M16 4v16M4 8h16M4 16h16",
  Card: "M5 5h14v14H5zM5 10h14",
  Heading: "M6 5v14M18 5v14M6 12h12",
  Paragraph: "M5 7h14M5 12h14M5 17h9",
  "Code block": "M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12",
  Shape: "M5 5h14v14H5z",
  Arrow: "M5 19L19 5M10 5h9v9",
};
const modeOf = (tab) => (tab?.isTodoTab ? "todo" : getWorkspaceTabMode(tab));
function KindIcon({ kind, mode }) {
  if (mode) return <WorkspaceModeIcon mode={mode} className="canvas-tab-icon" />;
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[kind] || ICON_PATHS.Shape} />
    </svg>
  );
}

/** "Link to…" / "Embed diagram…" picker: search tabs and the parts inside them (headings, code blocks, shapes), or create a new tab. */
export default function LinkPicker({ open, tabs, mode = "link", isDarkTheme = true, onClose, onPick }) {
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const isDiagram = mode === "diagram";

  const { sections, flat } = useMemo(() => buildPickerResults(tabs, query, { canvasOnly: isDiagram }), [tabs, query, isDiagram]);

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

  const hasTargets = flat.some((r) => r.action.type === "link");
  const emptyNote = hasTargets ? "" : query.trim()
    ? `Nothing matches “${query.trim()}”.`
    : isDiagram ? "No canvases yet. Create one to embed it here." : "Nothing to link to yet.";

  let row = -1;
  return createPortal(
    <div className="link-picker-backdrop" data-theme={isDarkTheme ? "dark" : "light"} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="link-picker" role="dialog" aria-modal="true" aria-label={isDiagram ? "Embed diagram" : "Link to"} onKeyDown={onKeyDown}>
        <div className="link-picker-head">
          <svg className="link-picker-search-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></svg>
          <input ref={inputRef} className="link-picker-input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={isDiagram ? "Search canvases and frames" : "Search tabs, headings, code, shapes"} aria-label="Search link targets" />
          <span className="link-picker-mode">{isDiagram ? "Embed diagram" : "Link to"}</span>
        </div>
        <div className="link-picker-list" ref={listRef} role="listbox">
          {emptyNote && <div className="link-picker-empty">{emptyNote}</div>}
          {sections.map((section) => (
            <div key={section.title || "create"} className={section.title ? "link-picker-group" : "link-picker-group is-actions"}>
              {section.title && <div className="link-picker-section">{section.title}</div>}
              {section.rows.map((r) => {
                row += 1;
                const mine = row;
                const isCreate = r.action.type === "create";
                const active = mine === index;
                return (
                  <button key={r.id} type="button" role="option" aria-selected={active} data-active={active} className={`link-picker-row${isCreate ? " is-create" : ""}`}
                    onMouseEnter={() => setIndex(mine)} onClick={() => onPick(r)}>
                    <span className="link-picker-icon"><KindIcon kind={isCreate ? "Create" : r.hint} mode={!isCreate && !r.action.part ? modeOf(tabs.find((tab) => tab.id === r.action.tabId)) : ""} /></span>
                    <span className="link-picker-label">{r.label.replace(/^\+\s*/, "")}</span>
                    {active ? <kbd className="link-picker-enter" aria-hidden="true">↵</kbd> : <span className="link-picker-hint">{r.hint}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="link-picker-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> {isDiagram ? "embed" : "select"}</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

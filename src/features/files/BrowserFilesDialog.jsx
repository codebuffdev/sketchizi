import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import WorkspaceModeIcon, { getWorkspaceTabMode } from "../workspace/WorkspaceModeIcon.jsx";
import { formatRelativeTime } from "../workspace/workspaceExport.js";
import { closeOnEscape } from "../hud/popoverEscape.js";
import { listBrowserFiles } from "./browserFilesStore.js";
import "../../styles/browser-files.css";

const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

/** "This browser": the files saved in this browser. Opens, renames and deletes them. */
export default function BrowserFilesDialog({ isDarkTheme, openIds, onOpen, onRename, onDelete, onClose }) {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState(null); // { id, name }
  const [deleting, setDeleting] = useState("");
  const editing = useRef(false);
  editing.current = Boolean(renaming || deleting);

  const refresh = useCallback(() => listBrowserFiles().then(setFiles, () => { setFiles([]); setError("The files in this browser could not be read."); }), []);
  useEffect(() => { refresh(); }, [refresh]);
  useLayoutEffect(() => closeOnEscape(() => { if (editing.current) { setRenaming(null); setDeleting(""); } else onClose(); }), [onClose]);

  const act = async (work, failed) => {
    setError("");
    try { await work(); } catch { setError(failed); }
    refresh();
  };
  const open = async (id) => {
    setError("");
    try { if (await onOpen(id)) { onClose(); return; } } catch { /* said below */ }
    setError("That file could not be opened.");
    refresh();
  };
  const rename = () => {
    const name = renaming?.name.trim();
    const before = files.find((file) => file.id === renaming?.id);
    setRenaming(null);
    if (name && before && name !== before.name) act(() => onRename(before.id, name), "That file could not be renamed.");
  };

  const needle = query.trim().toLowerCase();
  const shown = (files || []).filter((file) => file.name.toLowerCase().includes(needle));
  return (
    <div className="cloud-save-dialog-backdrop" data-theme={isDarkTheme ? "dark" : "light"} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="cloud-save-dialog browser-files" role="dialog" aria-modal="true" aria-labelledby="browser-files-title">
        <header className="browser-files-head">
          <h2 id="browser-files-title">This browser</h2>
          <button type="button" className="cloud-save-dialog-close" aria-label="Close" onClick={onClose}>×</button>
        </header>
        {files?.length > 0 && <input type="search" className="browser-files-search" autoFocus value={query} placeholder="Search" aria-label="Search files in this browser" autoComplete="off" spellCheck={false}
          onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && shown.length) open(shown[0].id); }} />}
        {error && <p className="cloud-save-dialog-error" role="alert">{error}</p>}
        {files && !shown.length && !error && <p className="browser-files-empty">{files.length ? "No matching files." : "Nothing here yet. Open a tab’s menu and choose Save in browser."}</p>}
        <ul className="browser-files-list">
          {shown.map((file) => (
            <li key={file.id} className="browser-files-row">
              <span className="browser-files-icon"><WorkspaceModeIcon mode={getWorkspaceTabMode(file)} /></span>
              {renaming?.id === file.id ? (
                <input className="browser-files-rename" autoFocus maxLength={120} aria-label="File name" value={renaming.name}
                  onFocus={(event) => event.target.select()} onChange={(event) => setRenaming({ id: file.id, name: event.target.value })}
                  onBlur={rename} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
              ) : (
                <button type="button" className="browser-files-open" title={file.name} onClick={() => open(file.id)}>
                  <strong>{file.name}</strong>
                  <small>{[openIds.includes(file.id) ? "Open now" : formatRelativeTime(file.updatedAt), file.about].filter(Boolean).join(" · ")}</small>
                </button>
              )}
              {deleting === file.id ? (
                <span className="browser-files-sure">
                  <button type="button" className="is-danger" autoFocus onClick={() => { setDeleting(""); act(() => onDelete(file.id), "That file could not be deleted."); }}>Delete for good</button>
                  <button type="button" onClick={() => setDeleting("")}>Keep</button>
                </span>
              ) : renaming?.id !== file.id && (
                <span className="browser-files-tools">
                  <button type="button" aria-label={`Rename ${file.name}`} title="Rename" onClick={() => setRenaming({ id: file.id, name: file.name })}><Icon d="m14 5 5 5M4 20l4.2-.9L19 8.3a2.1 2.1 0 0 0-3-3L5.2 16.1 4 20Z" /></button>
                  <button type="button" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => setDeleting(file.id)}><Icon d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

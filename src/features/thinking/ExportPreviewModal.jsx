import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildTodoGroups, tasksFromChecked, todoChecklistMarkdown, toMarkdownOutline } from "./exportModel.js";
import { useModalFocus } from "./useModalFocus.js";

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the textarea route */ }
  try {
    const area = document.createElement("textarea");
    area.value = text; area.setAttribute("readonly", ""); area.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(area); area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch { return false; }
}

/**
 * Live preview of what "Send to" will produce, built from the current board each time it opens. Todo is an
 * interactive checklist (untick what you do not want); Outline is the Markdown that would be copied.
 */
export default function ExportPreviewModal({ board, selectedIds = [], initialKind = "todo", onClose, onAddToTodo }) {
  const dialogRef = useRef(null);
  const toastTimer = useRef(0);
  const [kind, setKind] = useState(initialKind);
  const [toast, setToast] = useState("");
  useModalFocus(dialogRef, onClose);

  const groups = useMemo(() => buildTodoGroups(board), [board]);
  const allIds = useMemo(() => groups.flatMap((g) => g.items.map((i) => i.id)), [groups]);
  // Cards selected on the board win: sending a selection should not drag the rest of the board along.
  const [checked, setChecked] = useState(() => {
    const picked = allIds.filter((id) => selectedIds.includes(id));
    return new Set(picked.length ? picked : allIds);
  });
  const outline = useMemo(() => toMarkdownOutline(board), [board]);
  const checklist = useMemo(() => todoChecklistMarkdown(groups, checked), [groups, checked]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const say = useCallback((message) => { setToast(message); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(""), 2600); }, []);

  const toggle = (id) => setChecked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const copy = async () => {
    const text = kind === "todo" ? checklist : outline;
    if (!text.trim()) { say("Nothing to copy yet."); return; }
    say((await copyText(text)) ? (kind === "todo" ? "Checklist copied" : "Markdown copied") : "Could not reach the clipboard");
  };
  const addToTodo = () => {
    const inputs = tasksFromChecked(groups, checked);
    if (!inputs.length) { say("Tick at least one item."); return; }
    onAddToTodo(inputs);
  };

  return (
    <div className="tb-modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="tb-modal tb-export" role="dialog" aria-modal="true" aria-labelledby="tb-export-title" tabIndex={-1}>
        <header className="tb-modal-head">
          <div>
            <h2 id="tb-export-title">Send to</h2>
            <p>Built from the cards on this board right now.</p>
          </div>
          <button type="button" className="tb-icon-btn" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div className="tb-gallery-tabs" role="tablist" aria-label="Destination">
          <button type="button" role="tab" aria-selected={kind === "todo"} className={`tb-gallery-tab${kind === "todo" ? " is-on" : ""}`} onClick={() => { setKind("todo"); setToast(""); }} data-autofocus>Todo</button>
          <button type="button" role="tab" aria-selected={kind === "outline"} className={`tb-gallery-tab${kind === "outline" ? " is-on" : ""}`} onClick={() => { setKind("outline"); setToast(""); }}>Outline for Pages</button>
        </div>

        {kind === "todo" ? (
          <div className="tb-export-body" role="tabpanel" aria-label="Todo preview">
            {groups.length === 0 ? (
              <p className="tb-export-empty">No hypotheses, insights or open questions yet. Add some cards and they will show up here as tasks.</p>
            ) : (
              <>
                <div className="tb-export-bar">
                  <span>{checked.size} of {allIds.length} selected</span>
                  <button type="button" className="tb-link-btn" onClick={() => setChecked(new Set(checked.size === allIds.length ? [] : allIds))}>{checked.size === allIds.length ? "Clear all" : "Select all"}</button>
                </div>
                {groups.map((group) => (
                  <section key={group.type} className="tb-export-group" style={{ "--chip": group.color }}>
                    <h3><i aria-hidden="true" />{group.label}<b>{group.items.length}</b></h3>
                    <ul>
                      {group.items.map((item) => (
                        <li key={item.id}>
                          <label className="tb-export-item">
                            <input type="checkbox" checked={checked.has(item.id)} onChange={() => toggle(item.id)} />
                            <span>{item.text}</span>
                            {item.card.tags.map((tag) => <em key={tag} className="tb-export-tag">#{tag}</em>)}
                          </label>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </>
            )}
          </div>
        ) : (
          <div className="tb-export-body" role="tabpanel" aria-label="Outline preview">
            <pre className="tb-export-md" tabIndex={0}>{outline}</pre>
          </div>
        )}

        <footer className="tb-modal-foot">
          <span className="tb-export-toast" role="status" aria-live="polite">{toast}</span>
          <div className="tb-modal-actions">
            <button type="button" className="tb-btn" onClick={copy}>{kind === "todo" ? "Copy Checklist" : "Copy Markdown"}</button>
            {kind === "todo" && <button type="button" className="tb-btn is-primary" onClick={addToTodo} disabled={checked.size === 0}>{checked.size ? `Add ${checked.size} to Todo` : "Add to Todo"}</button>}
          </div>
        </footer>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { registerFileNameDialogHost } from "./fileNameDialogService.js";

const KNOWN_EXTENSION = /\.(excalidraw|sketchizi|json)$/i;

/** The dialog itself. Looks like the Cloud save dialog (same classes and theme tokens). */
export function FileNameDialog({ title = "Save drawing as", description = "", label = "File name", defaultValue = "", confirmLabel = "Save", isDarkTheme = true, onSubmit, onCancel }) {
  const [value, setValue] = useState(defaultValue);
  const inputRef = useRef(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    // Select the base name only, so typing replaces the name but keeps ".sketchizi".
    const extension = KNOWN_EXTENSION.exec(defaultValue)?.[0] || "";
    input.setSelectionRange(0, defaultValue.length - extension.length);
  }, [defaultValue]);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      onCancel();
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  }, [onCancel]);

  const submit = (event) => {
    event.preventDefault();
    const name = value.trim();
    if (!name) { setError("A filename is required."); return; }
    onSubmit(name);
  };

  return (
    <div className="cloud-save-dialog-backdrop" data-theme={isDarkTheme ? "dark" : "light"} onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="cloud-save-dialog file-name-dialog" role="dialog" aria-modal="true" aria-labelledby="file-name-dialog-title">
        <div className="cloud-save-dialog-header">
          <div>
            <h2 id="file-name-dialog-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="cloud-save-dialog-close" aria-label="Close dialog" onClick={onCancel}>×</button>
        </div>
        <form onSubmit={submit}>
          <div className="cloud-save-dialog-fields">
            <label htmlFor="file-name-dialog-input">{label}
              <input
                id="file-name-dialog-input" ref={inputRef} value={value} maxLength={180} spellCheck={false} autoComplete="off"
                onChange={(event) => { setValue(event.target.value); if (error) setError(""); }}
              />
            </label>
          </div>
          {error && <p className="cloud-save-dialog-error" role="alert">{error}</p>}
          <div className="cloud-save-dialog-actions">
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="submit" className="primary" disabled={!value.trim()}>{confirmLabel}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** Mount once. Owns the pending request and resolves the promise handed out by requestFileName(). */
export default function FileNameDialogHost({ isDarkTheme }) {
  const [request, setRequest] = useState(null);
  const pendingRef = useRef(null);

  const settle = useCallback((result) => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setRequest(null);
    pending?.(result);
  }, []);

  useEffect(() => registerFileNameDialogHost((options) => new Promise((resolve) => {
    pendingRef.current?.(null); // a newer request replaces an unanswered one
    pendingRef.current = resolve;
    setRequest(options);
  })), []);

  useEffect(() => () => { pendingRef.current?.(null); pendingRef.current = null; }, []);

  if (!request) return null;
  return (
    <FileNameDialog
      {...request} isDarkTheme={isDarkTheme}
      onSubmit={settle} onCancel={() => settle(null)}
    />
  );
}

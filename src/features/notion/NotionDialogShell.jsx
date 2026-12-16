import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import "./notion.css";

/** Modal frame shared by the Notion dialogs: portal into the app (keeps its theme), Escape closes, focus moves inside. */
export default function NotionDialogShell({ title, subtitle, onClose, isDarkTheme = true, narrow = false, footer = null, labelId, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus();
    const onKey = (event) => { if (event.key === "Escape") { event.stopPropagation(); onClose?.(); } };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, [onClose]);
  const id = labelId || "notion-dialog-title";
  const host = (typeof document !== "undefined" && (document.querySelector(".app") || document.body)) || null;
  const dialog = (
    <div className="notion-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <section ref={ref} tabIndex={-1} className={`notion-dialog${isDarkTheme ? " is-dark" : ""}${narrow ? " is-narrow" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="notion-dialog-header">
          <div>
            <h2 id={id}>{title}</h2>
            {subtitle && <div className="notion-dialog-sub">{subtitle}</div>}
          </div>
          <button type="button" className="notion-dialog-close" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="notion-dialog-body">{children}</div>
        {footer && <footer className="notion-dialog-footer">{footer}</footer>}
      </section>
    </div>
  );
  return host ? createPortal(dialog, host) : dialog;
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./notion-save.css";

const ANCHORS = ['[data-testid="topbar-save-to-notion"]', '[data-testid="markdown-zen-save-to-notion"]'];
const GAP = 8;
const EDGE = 12;

function findAnchor() {
  if (typeof document === "undefined") return null;
  for (const selector of ANCHORS) {
    const el = document.querySelector(selector);
    if (el && el.getClientRects().length) return el;
  }
  return null;
}

/** Where the panel sits: under the button that opened it, right edges aligned; centred when there is no button. */
function measure() {
  if (typeof window === "undefined") return null;
  const anchor = findAnchor();
  if (!anchor || window.innerWidth < 640) return null;
  const rect = anchor.getBoundingClientRect();
  const top = Math.round(rect.bottom + GAP);
  const right = Math.max(EDGE, Math.round(window.innerWidth - rect.right));
  return { top, right, maxHeight: Math.max(320, window.innerHeight - top - EDGE) };
}

/** Notion's mark, drawn from the app's existing glyph so it follows the text colour. */
export function NotionMark({ size = 18 }) {
  return <span className="nsv-mark" style={{ width: size, height: size }} aria-hidden="true" />;
}

/**
 * The "Save to Notion" panel frame: a dropdown anchored under the top-bar button (a sheet on small screens),
 * Notion-styled. Escape or a click outside closes it; focus moves in and returns to the button afterwards.
 */
export default function NotionSavePanel({ title = "Save to Notion", subtitle = null, isDarkTheme = false, onClose, footer = null, footnote = null, labelId = "notion-save-title", centered = false, children }) {
  const ref = useRef(null);
  const [place, setPlace] = useState(() => (centered ? null : measure()));

  const reposition = useCallback(() => setPlace(centered ? null : measure()), [centered]);
  useLayoutEffect(() => {
    reposition();
    window.addEventListener("resize", reposition);
    return () => window.removeEventListener("resize", reposition);
  }, [reposition]);

  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.focus({ preventScroll: true });
    const anchor = findAnchor();
    anchor?.classList.add("is-notion-open");
    const onKey = (event) => { if (event.key === "Escape") { event.stopPropagation(); onClose?.(); } };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      anchor?.classList.remove("is-notion-open");
      if (previous && typeof previous.focus === "function") previous.focus({ preventScroll: true });
    };
  }, [onClose]);

  const style = place ? { top: place.top, right: place.right, maxHeight: place.maxHeight } : undefined;
  const host = (typeof document !== "undefined" && (document.querySelector(".app") || document.body)) || null;
  const panel = (
    <div className={`nsv-layer${place ? " is-anchored" : " is-centered"}`} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
      <section ref={ref} tabIndex={-1} style={style} className={`nsv-panel${isDarkTheme ? " is-dark" : ""}`} role="dialog" aria-modal="true" aria-labelledby={labelId}>
        <header className="nsv-header">
          <span className="nsv-logo"><NotionMark size={22} /></span>
          <div className="nsv-header-text">
            <h2 id={labelId}>{title}</h2>
            {subtitle && <div className="nsv-header-sub">{subtitle}</div>}
          </div>
        </header>
        <div className="nsv-body">{children}</div>
        {footer && <footer className="nsv-footer"><div className="nsv-footer-row">{footer}</div>{footnote && <p className="nsv-footnote">{footnote}</p>}</footer>}
      </section>
    </div>
  );
  return host ? createPortal(panel, host) : panel;
}

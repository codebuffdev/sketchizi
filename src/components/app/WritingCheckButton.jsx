import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import usePresence from "../../features/hud/usePresence.js";
import { analyzeWriting, gradeLabel, isFixable, readingTimeLabel } from "../../features/canvas/writingCheck.js";

const PANEL_WIDTH = 344;

/**
 * Writing check for the text contextual dock: stats, a list of findings with one-click fixes, and "Fix all" for
 * mechanical errors. All analysis is local (see writingCheck.js). The panel only reads `text`; applying a fix
 * is delegated to `onFix(ids | "all")`, which the dock turns into one undoable scene update.
 *
 * `applyHint` is why fixes are unavailable right now ("" when they are available).
 */
export default function WritingCheckButton({ text = "", hasTarget = false, applyHint = "", onFix, preserveFocus = false }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const { mounted, closing } = usePresence(open, 130);
  const { stats, issues } = useMemo(() => analyzeWriting(text), [text]);
  const mechanical = issues.filter((issue) => issue.severity === "fix" && isFixable(issue));
  const style = issues.filter((issue) => issue.severity === "style");
  const canApply = hasTarget && !applyHint;
  const keep = preserveFocus ? (event) => event.preventDefault() : undefined;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      if (!preserveFocus) triggerRef.current?.focus();
    };
    const onPointer = (event) => {
      if (triggerRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("resize", close, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("resize", close, true);
    };
  }, [open, preserveFocus]);

  // A text box that disappears or is deselected leaves nothing to show.
  useEffect(() => { if (!hasTarget) setOpen(false); }, [hasTarget]);

  const toggle = () => {
    if (open) { setOpen(false); return; }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.left + rect.width / 2 - PANEL_WIDTH / 2, window.innerWidth - PANEL_WIDTH - 8));
    // The dock sits at the bottom of the screen, so the panel opens upward from it.
    setPosition({ left, bottom: Math.max(8, window.innerHeight - rect.top + 10) });
    setOpen(true);
  };

  const total = issues.length;
  const label = !hasTarget
    ? "Writing check: select a text box"
    : total ? `Writing check: ${total} ${total === 1 ? "suggestion" : "suggestions"}` : "Writing check: no issues";

  const renderIssue = (issue) => (
    <li key={issue.id} className="sk-writing-issue">
      <div className="sk-writing-issue-head">
        <span className={`sk-writing-chip is-${issue.severity}`}>{issue.label}</span>
        {isFixable(issue) && canApply && (
          <button type="button" className="sk-writing-fix" onMouseDown={keep} onClick={() => onFix?.([issue.id])}
            title={issue.replacement === "" ? "Remove" : `Replace with “${issue.replacement}”`}>
            Fix
          </button>
        )}
      </div>
      <p className="sk-writing-message">{issue.message}</p>
      <p className="sk-writing-excerpt">
        <span>{issue.excerpt.before}</span><mark>{issue.excerpt.match}</mark><span>{issue.excerpt.after}</span>
      </p>
    </li>
  );

  return (
    <div className="sk-writing">
      <button ref={triggerRef} type="button" className="sk-tool-writing" aria-label={label} title={label}
        aria-haspopup="dialog" aria-expanded={open} disabled={!hasTarget} onMouseDown={keep} onClick={toggle}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13 7 4 4" /><path d="M12 20h8" />
        </svg>
        {hasTarget && total > 0 && <span className="sk-writing-badge" aria-hidden="true">{total > 9 ? "9+" : total}</span>}
      </button>
      {mounted && position && createPortal(
        <div ref={panelRef} className={`sk-writing-panel${closing ? " is-closing" : ""}`} role="dialog" aria-label="Writing check"
          style={{ position: "fixed", left: position.left, bottom: position.bottom, width: PANEL_WIDTH }} onMouseDown={keep}>
          <div className="sk-writing-stats" aria-live="polite">
            <span><b>{stats.words}</b> {stats.words === 1 ? "word" : "words"}</span>
            <span><b>{stats.sentences}</b> {stats.sentences === 1 ? "sentence" : "sentences"}</span>
            {stats.words > 0 && <span>{readingTimeLabel(stats.readingSeconds)}</span>}
            {stats.grade != null && <span>Grade <b>{stats.grade}</b> · {gradeLabel(stats.grade)}</span>}
          </div>
          {!stats.words ? (
            <p className="sk-writing-empty">Nothing to check yet. Type something in this text box.</p>
          ) : !total ? (
            <p className="sk-writing-empty">No issues found. This reads cleanly.</p>
          ) : (
            <div className="sk-writing-body">
              {mechanical.length > 0 && <section aria-label="Errors">
                <h3>Errors <span>{mechanical.length}</span></h3>
                <ul>{mechanical.map(renderIssue)}</ul>
              </section>}
              {style.length > 0 && <section aria-label="Style suggestions">
                <h3>Style <span>{style.length}</span></h3>
                <ul>{style.map(renderIssue)}</ul>
              </section>}
            </div>
          )}
          {mechanical.length > 0 && (
            <div className="sk-writing-foot">
              <button type="button" className="sk-writing-fix-all" disabled={!canApply} onMouseDown={keep} onClick={() => onFix?.("all")}>
                Fix all errors ({mechanical.length})
              </button>
              {!canApply && <span className="sk-writing-hint">{applyHint || "Select a text box to apply fixes."}</span>}
              {canApply && <span className="sk-writing-hint">Style suggestions are never changed automatically.</span>}
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

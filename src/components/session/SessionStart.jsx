import { useEffect, useRef } from "react";
import { colorForParticipant } from "../../collaboration.js";
import "../../styles/session-start.css";

const Cursor = ({ className, name, color }) => (
  <span className={`ss-cursor ${className}`} style={{ "--person": color }}>
    <svg viewBox="0 0 20 20" width="18" height="18"><path d="M3 2.5 17 9l-6.2 1.9L8 17z" /></svg><b>{name}</b>
  </span>
);

/** The same drawing with two people in it. Your cursor carries the name the others will read, as you type it. */
function Preview({ name, other, color }) {
  return (
    <div className="ss-preview" aria-hidden="true">
      <svg className="ss-drawing" viewBox="0 0 400 128"><rect x="96" y="40" width="76" height="46" rx="8" /><path d="M172 63h48m-8-7 8 7-8 7" /><circle cx="254" cy="63" r="28" /></svg>
      <Cursor className="is-other" name={other} color={color === "#0e7490" ? "#c2410c" : "#0e7490"} />
      <Cursor className="is-you" name={name} color={color} />
    </div>
  );
}

/** Starting a live session, or joining one through its link. `error` is said above the buttons. */
export default function SessionStart({ mode, selfId, draftName, setDraftName, displayName, setDisplayName, creationState, joinState, error, onCreate, onJoin, onClose }) {
  const create = mode === "create";
  const busy = create ? creationState === "creating" : joinState === "joining";
  const blocked = create && creationState === "blocked";
  const value = create ? draftName : displayName;
  const inputRef = useRef(null);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, [mode]);
  const submit = (event) => {
    event.preventDefault();
    if (busy || !value.trim()) return;
    if (create) onCreate(); else onJoin();
  };
  return (
    <div className="collaboration-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="collaboration-dialog ss-dialog" role="dialog" aria-modal="true" aria-labelledby="collaboration-title">
        <button type="button" className="ss-close" onClick={onClose} aria-label="Close"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        <Preview name={displayName.trim() || "You"} other={create ? "Guest" : "Host"} color={colorForParticipant(selfId)} />
        <form className="ss-body" onSubmit={submit}>
          <h2 id="collaboration-title">{create ? "Start a live session" : "Join the live session"}</h2>
          <p>{create ? "You get a link to send. Whoever opens it can look, and you decide who may edit." : "You were invited to work on this together. You can look right away, and ask the host to edit."}</p>
          {!blocked && (
            <label className="ss-field">
              <span>{create ? "Session name" : "Your name"}</span>
              <input ref={inputRef} className="ob-input" disabled={busy} value={value} maxLength={create ? 120 : 48} autoComplete={create ? "off" : "name"} placeholder={create ? "What you are working on" : "What the others will see"} onChange={(event) => (create ? setDraftName : setDisplayName)(event.target.value)} />
            </label>
          )}
          {error && <p className="ss-error" role="alert">{error}</p>}
          <div className="ss-actions">
            <button type="button" className="ob-plain" disabled={busy} onClick={onClose}>{blocked ? "Close" : "Cancel"}</button>
            {!blocked && <button type="submit" className="ob-gold" disabled={busy || !value.trim()}>{busy && <i className="ss-spinner" aria-hidden="true" />}{create ? (busy ? "Starting…" : "Start session") : busy ? "Joining…" : joinState === "failed" ? "Try again" : "Join session"}</button>}
          </div>
          <span className="ss-status" role="status">{busy ? (create ? "Starting the session" : "Connecting. This may take a few seconds.") : ""}</span>
        </form>
      </section>
    </div>
  );
}

import { useEffect, useId, useState } from "react";

/** A text box that hands over its value on Enter or when it is left. `onSave(value)` may answer with what is wrong, which stays under the box. */
export function Field({ label, value, onSave, placeholder, mono = true, width, hint, disabled }) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  useEffect(() => { setDraft(value); setError(""); }, [value]);
  const save = () => { if (draft.trim() === String(value).trim()) { setError(""); return; } setError(onSave(draft.trim()) || ""); };
  return (
    <div className={`nl-field${error ? " has-error" : ""}`} style={width ? { flex: "none", width } : undefined}>
      {label && <label htmlFor={id}>{label}</label>}
      <input id={id} className={mono ? "nl-mono" : ""} value={draft} placeholder={placeholder} disabled={disabled} spellCheck={false} autoComplete="off" aria-label={label ? undefined : placeholder} aria-invalid={Boolean(error)}
        onChange={(event) => { setDraft(event.target.value); setError(""); }} onBlur={save}
        onKeyDown={(event) => { if (event.key === "Enter") save(); if (event.key === "Escape") { setDraft(value); setError(""); event.stopPropagation(); } }} />
      {error ? <p className="nl-error" role="alert">{error}</p> : hint ? <p className="nl-hint">{hint}</p> : null}
    </div>
  );
}
export function Choice({ label, value, options, onChange }) {
  return (
    <div className="nl-segments" role="group" aria-label={label}>
      {options.map(([key, text, title]) => <button key={key} type="button" title={title} aria-pressed={value === key} className={value === key ? "is-on" : ""} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}
export function Toggle({ on, onChange, label, small }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className={`nl-toggle${small ? " is-small" : ""}`} onClick={() => onChange(!on)}><i /></button>;
}
export const Section = ({ title, children, action }) => <section className="nl-section"><header><h3>{title}</h3>{action}</header>{children}</section>;
/** A part of the form that stays closed until it is needed; `note` says in a word or two what is in it. */
export function Fold({ title, note, open = false, children }) {
  return <details className="nl-section nl-fold" open={open || undefined}><summary><h3>{title}</h3><small>{note}</small></summary><div>{children}</div></details>;
}

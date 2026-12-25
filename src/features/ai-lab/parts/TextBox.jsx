import { useId } from "react";

/** A text of one's own, with a limit. */
export default function TextBox({ label, value, max, rows = 4, hint, onChange }) {
  const id = useId();
  return (
    <div className="nl-field">
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={rows} maxLength={max} value={value} spellCheck={false} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(event) => onChange(event.target.value)} />
      {hint && <p id={`${id}-hint`} className="nl-hint">{hint}</p>}
    </div>
  );
}

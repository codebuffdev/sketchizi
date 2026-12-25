import { useEffect, useId, useState } from "react";

const tidy = (value) => String(Math.round(value * 1000) / 1000);
/** A slider with a number field for exact values. */
export default function NumberSlider({ label, hint, value, min, max, step = 0.05, onChange }) {
  const id = useId();
  const [draft, setDraft] = useState(null);
  useEffect(() => setDraft(null), [value]);
  const save = () => {
    const number = Number(String(draft ?? "").replace(",", ".").replace("−", "-"));
    if (draft !== null && draft.trim() && Number.isFinite(number)) onChange(Math.min(max, Math.max(min, number)));
    setDraft(null);
  };
  return (
    <div className="ai-slider">
      <label htmlFor={id}>{label}</label>
      <input className="ai-range" type="range" aria-label={`${label}, slider`} min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <input id={id} className="nl-mono" inputMode="decimal" autoComplete="off" value={draft ?? tidy(value)} aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => setDraft(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === "Enter") save(); if (event.key === "Escape" && draft !== null) { setDraft(null); event.stopPropagation(); } }} />
      {hint && <p id={`${id}-hint`} className="nl-hint">{hint}</p>}
    </div>
  );
}

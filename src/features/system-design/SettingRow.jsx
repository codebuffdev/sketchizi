import { useEffect, useRef, useState } from "react";
import { focusVisibleCanvas } from "../canvas/presetShapeInsertion.js";

/** One line of the settings panel: the name on the left, what you change on the right. */
export function SettingRow({ name, children }) {
  return <div className="sd-row"><span>{name}</span>{children}</div>;
}

/**
 * A number with its unit. It is saved on Enter, on leaving the field and with the arrow keys, never halfway through typing.
 * Give it a `key` with the part's id: a field that goes away with something typed in it still saves to its own part.
 */
export function NumberRow({ name, label = name, unit = "", value, min = 0, max = Infinity, step = 1, placeholder, optional = false, disabled, onSave }) {
  const [draft, setDraft] = useState(null); // null = nothing typed
  const shown = draft ?? (value ? String(value) : optional ? "" : String(value ?? 0));
  const latest = useRef(null);
  const save = (text) => {
    setDraft(null);
    const typed = text.trim();
    if (!typed && !optional) return;
    const number = Number(typed);
    if (!Number.isFinite(number)) return;
    const next = !typed || (optional && number <= 0) ? 0 : Math.min(max, Math.max(min, number));
    if (next !== (value ?? 0)) onSave(next);
  };
  latest.current = { draft, save };
  useEffect(() => () => { const { draft: typed, save: keep } = latest.current; if (typed !== null) keep(typed); }, []);
  return (
    <label className="sd-row">
      <span>{name}</span>
      <span className="sd-number">
        <input aria-label={label} type="text" inputMode="decimal" autoComplete="off" value={shown} placeholder={placeholder} disabled={disabled}
          onChange={(event) => setDraft(event.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
          onFocus={(event) => event.target.select()}
          onBlur={() => { if (latest.current.draft !== null) save(latest.current.draft); }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") { event.currentTarget.blur(); focusVisibleCanvas(); }
            if (event.key === "Escape") { latest.current.draft = null; setDraft(null); focusVisibleCanvas(); }
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              save(String(Math.max(min, (Number(shown) || 0) + (event.key === "ArrowUp" ? step : -step))));
            }
          }} />
        {unit && <i>{unit}</i>}
      </span>
    </label>
  );
}

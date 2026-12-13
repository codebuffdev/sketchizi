import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "./icons.jsx";
import { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES, POMODORO_PRESETS, clampPomodoroMinutes } from "./taskModel.js";

/** Closes `open` popovers on an outside press. Capture phase so it also beats stopPropagation in the host. */
function useAway(ref, open, close) {
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => { if (!ref.current?.contains(event.target)) close(); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [ref, open, close]);
}

/**
 * Steel-mist replacement for a native <select>. One cell of the Status / Priority / Due strip.
 * Listbox semantics: focus stays on the trigger; Arrow keys move, Enter/Space picks, Escape closes.
 * `options` is `[{ key, label, node? }]`; `node` overrides how the option is drawn in the menu.
 */
export function PropPopover({ caption, value, options, onPick, trigger, align = "left" }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef(null);
  const uid = useId();
  const close = () => setOpen(false);
  useAway(root, open, close);

  const selected = Math.max(0, options.findIndex((o) => o.key === value));
  const toggle = () => { setActive(selected); setOpen((o) => !o); };
  const pick = (option) => { setOpen(false); onPick(option.key); };
  const onKeyDown = (event) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setActive(selected); setOpen(true); }
      return;
    }
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(options[active]); }
    else if (event.key === "Tab") setOpen(false);
  };

  return (
    <div className="tm-prop" ref={root}>
      <span className="tm-prop-cap">{caption}</span>
      <button type="button" className="tm-prop-trigger" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${uid}-list` : undefined}
        aria-activedescendant={open ? `${uid}-opt-${active}` : undefined} aria-label={`${caption}: ${options[selected]?.label ?? ""}. Change`}
        onClick={toggle} onKeyDown={onKeyDown}>
        <span className="tm-prop-value">{trigger}</span>
        <ChevronDown size={12} strokeWidth={2.4} className="tm-prop-caret" />
      </button>
      {open && (
        <ul className={`tm-prop-menu is-${align}`} role="listbox" id={`${uid}-list`} aria-label={caption}>
          {options.map((option, i) => (
            <li key={option.key} id={`${uid}-opt-${i}`} role="option" aria-selected={option.key === value}
              className={`${i === active ? "is-active" : ""}${option.key === value ? " is-selected" : ""}`}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(option)}>
              <span className="tm-prop-opt">{option.node ?? option.label}</span>
              {option.key === value && <Check size={13} strokeWidth={3} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 15m / 25m / 45m / 60m. Custom lengths are typed straight into the readout, so there is no number box here. */
export function DurationPresets({ minutes, onChange, disabled = false }) {
  return (
    <div className="tm-presets" role="group" aria-label="Pomodoro length" title={disabled ? "The timer is busy on another task" : undefined}>
      {POMODORO_PRESETS.map((m) => (
        <button key={m} type="button" className={m === minutes ? "is-active" : ""} aria-pressed={m === minutes} disabled={disabled} onClick={() => onChange(m)}>{m}m</button>
      ))}
    </div>
  );
}

/**
 * The big `25:00` digits. While `editable` (Pomodoro, idle, timer not busy elsewhere) a click turns them into a
 * compact minutes field: Enter or blur applies, Escape cancels, anything that is not whole minutes reverts.
 */
export function EditableReadout({ shown, minutes, editable, onCommit }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(minutes));
  const settled = useRef(false);

  useEffect(() => { if (!editable) setEditing(false); }, [editable]);

  const begin = () => { settled.current = false; setDraft(String(minutes)); setEditing(true); };
  const finish = (apply) => {
    if (settled.current) return;
    settled.current = true;
    setEditing(false);
    if (apply && /^\d+$/.test(draft.trim())) {
      const next = clampPomodoroMinutes(draft);
      if (next !== minutes) onCommit(next);
    }
  };

  if (editing) {
    return (
      <span className="tm-readout is-editing">
        <input autoFocus inputMode="numeric" value={draft} maxLength={3} aria-label={`Pomodoro minutes, ${MIN_POMODORO_MINUTES} to ${MAX_POMODORO_MINUTES}`}
          onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))} onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); finish(true); }
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(false); }
          }} />
        <small>min</small>
      </span>
    );
  }
  if (!editable) return <span className="tm-readout" aria-live="off">{shown}</span>;
  return <button type="button" className="tm-readout is-editable" title="Click to set minutes" aria-label={`${shown}. Edit Pomodoro minutes`} onClick={begin}>{shown}</button>;
}

/** `+ Link blocker` and its menu of eligible upstream tasks (the caller has already removed self, linked and circular ones). */
export function LinkBlockerMenu({ candidates, onLink }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const close = () => setOpen(false);
  useAway(root, open, close);
  return (
    <div className="tm-link" ref={root}>
      <button type="button" className="tm-link-btn-inline" aria-haspopup="listbox" aria-expanded={open}
        onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
        <Plus size={12} strokeWidth={2.4} /> Link blocker
      </button>
      {open && (
        <ul className="tm-link-menu" role="listbox" aria-label="Tasks that can block this one"
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}>
          {candidates.length === 0 && <li className="tm-link-empty" role="presentation">No tasks can be linked</li>}
          {candidates.map((t) => (
            <li key={t.id} role="option" aria-selected="false">
              <button type="button" onClick={() => { setOpen(false); onLink(t.id); }}>
                <i className={`tm-dot is-${t.status.toLowerCase()}`} aria-hidden="true" />
                <span>{t.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

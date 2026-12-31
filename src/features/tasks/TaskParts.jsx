import React, { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Check, ChevronDown, CircleDot, Flame, Infinity as InfinityIcon, Lock } from "./icons.jsx";
import { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES, POMODORO_PRESETS, PRIORITIES, clampPomodoroMinutes, formatDay, tagKey } from "./taskModel.js";
import { useTags } from "./useTaskStore.js";

/** Lets portaled overlays pick up the light/dark theme of the Task Manager that opened them. */
export const TaskThemeContext = createContext(false);

/**
 * Renders overlays (inspector, palette, modals, Zen, toasts) directly in document.body so they
 * sit above Sketchizi's floating chrome (tab strip, theme/AI/sign-in toolbar) at all times.
 */
export function PortalLayer({ children }) {
  const dark = useContext(TaskThemeContext);
  if (typeof document === "undefined") return null;
  return createPortal(<div className={`tm-theme tm-portal${dark ? " is-dark" : ""}`}>{children}</div>, document.body);
}

/** "#work" with the colour of its group. With `onPick` it is a button that shows only that group. */
export function Tag({ tag, onPick }) {
  const tags = useTags();
  if (!tag) return null;
  const key = tagKey(tag), entry = tags.find((item) => item.key === key);
  const look = <><i className={`tm-tag-dot is-c${entry?.color ?? 0}`} aria-hidden="true" />#{entry?.tag ?? tag}</>;
  if (!onPick) return <span className="tm-tag">{look}</span>;
  return <button type="button" className="tm-tag" title={`Show only #${entry?.tag ?? tag}`} onClick={(event) => { event.stopPropagation(); onPick(key); }}>{look}</button>;
}

/** One distinct colour AND symbol per level, so priority never relies on colour alone. */
const PRIORITY_ICONS = [Flame, ArrowUp, CircleDot, ArrowDown];

export function PriorityBadge({ priority, showName = false, plain = false }) {
  const level = PRIORITIES[priority] || PRIORITIES[2];
  const Icon = PRIORITY_ICONS[level.value];
  return (
    <span className={`tm-pri tm-pri-${level.value}`} title={`${level.label} · ${level.name}`}>
      <Icon size={11} strokeWidth={2.4} />{plain ? level.name : showName ? `${level.label} · ${level.name}` : level.label}
    </span>
  );
}

/**
 * Click-to-open priority menu shared by the quick-add bar and the inspector.
 * Listbox semantics: focus stays on the trigger; Arrow keys move, Enter picks, Escape closes.
 */
export function PriorityDropdown({ value, onChange, variant = "compact", label = "Priority" }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(value);
  const root = useRef(null);
  const uid = useId();
  const listId = `${uid}-list`;

  useEffect(() => {
    if (!open) return undefined;
    setActive(value);
    const away = (event) => { if (!root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, value]);

  const pick = (next) => { onChange(next); setOpen(false); };
  const onKeyDown = (event) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); }
      return;
    }
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((a) => Math.min(3, a + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(active); }
    else if (event.key === "Tab") setOpen(false);
  };

  return (
    <div className={`tm-pri-dd is-${variant}`} ref={root}>
      <button type="button" className="tm-pri-trigger" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-label={`${label}: ${PRIORITIES[value].label} ${PRIORITIES[value].name}. Change`} aria-activedescendant={open ? `${uid}-opt-${active}` : undefined}
        onClick={() => setOpen((o) => !o)} onKeyDown={onKeyDown}>
        <PriorityBadge priority={value} showName={variant === "field"} />
        <ChevronDown size={12} strokeWidth={2.4} className="tm-pri-caret" />
      </button>
      {open && (
        <ul className="tm-pri-menu" role="listbox" id={listId} aria-label={label}>
          {PRIORITIES.map((p) => (
            <li key={p.value} id={`${uid}-opt-${p.value}`} role="option" aria-selected={p.value === value}
              className={`${p.value === active ? "is-active" : ""}${p.value === value ? " is-selected" : ""}`}
              onMouseEnter={() => setActive(p.value)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p.value)}>
              <PriorityBadge priority={p.value} showName />
              {p.value === value && <Check size={13} strokeWidth={3} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Preset pills plus a free minutes field. Commits on Enter/blur; invalid text reverts. */
export function PomodoroDurationPicker({ minutes, onChange, disabled = false, compact = false }) {
  const [draft, setDraft] = useState(String(minutes));
  useEffect(() => setDraft(String(minutes)), [minutes]);
  const commit = () => {
    if (!/^\d+$/.test(draft.trim())) { setDraft(String(minutes)); return; }
    const next = clampPomodoroMinutes(draft);
    setDraft(String(next));
    if (next !== minutes) onChange(next);
  };
  return (
    <div className={`tm-dur${compact ? " is-compact" : ""}`} role="group" aria-label="Pomodoro length" title={disabled ? "The timer is busy on another task" : undefined}>
      {POMODORO_PRESETS.map((m) => (
        <button key={m} type="button" className={`tm-dur-pill${m === minutes ? " is-active" : ""}`} aria-pressed={m === minutes} disabled={disabled} onClick={() => onChange(m)}>{m}m</button>
      ))}
      <label className="tm-dur-custom">
        <input type="number" inputMode="numeric" min={MIN_POMODORO_MINUTES} max={MAX_POMODORO_MINUTES} step={1} value={draft} disabled={disabled}
          aria-label={`Custom Pomodoro minutes, ${MIN_POMODORO_MINUTES} to ${MAX_POMODORO_MINUTES}`}
          onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape") { setDraft(String(minutes)); e.stopPropagation(); e.currentTarget.blur(); } }} />
        <span>min</span>
      </label>
    </div>
  );
}

/** What the task waits for. `short` is for the graph, where a line already leads to it. */
export function BlockedPill({ blockers = [], short = false }) {
  const names = blockers.map((t) => t.title).join(", ");
  return <span className="tm-blocked" title={`Waits for: ${names}`}><Lock size={11} strokeWidth={2.2} /><span>{short ? "Waits" : `Waits for ${blockers[0]?.title}${blockers.length > 1 ? ` and ${blockers.length - 1} more` : ""}`}</span></span>;
}

export function CanvasPill({ link, onOpen }) {
  if (!link) return null;
  return (
    <button type="button" className="tm-canvas-pill" title={`Preview canvas node: ${link.node}`}
      onClick={(e) => { e.stopPropagation(); onOpen(link); }} onPointerDown={(e) => e.stopPropagation()}>
      <InfinityIcon size={11} strokeWidth={2.2} /><span>{link.node}</span>
    </button>
  );
}

export function DueLabel({ dueDate }) {
  if (!dueDate) return null;
  const label = formatDay(dueDate);
  return <span className={`tm-due${label === "Today" ? " is-today" : ""}`}>{label}</span>;
}

/**
 * `locked` (the task is blocked) keeps the button clickable on purpose: the click is what raises the
 * "Blocked by: …" toast, so it uses aria-disabled rather than the disabled attribute.
 */
export function CheckCircle({ done, onToggle, label, locked = false, lockedHint = "", hint = "" }) {
  const isLocked = locked && !done;
  return (
    <button type="button" className={`tm-check${done ? " is-done" : ""}${isLocked ? " is-locked" : ""}`} role="checkbox" aria-checked={done}
      aria-disabled={isLocked || undefined} aria-label={isLocked && lockedHint ? `${label} (${lockedHint})` : label} title={isLocked ? lockedHint : hint || undefined}
      onClick={(e) => { e.stopPropagation(); onToggle(); }} onPointerDown={(e) => e.stopPropagation()}>
      {done && <Check size={11} strokeWidth={3.2} />}
    </button>
  );
}

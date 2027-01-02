import { BarIcon } from "../../components/app/barParts.jsx";
import React, { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Plus } from "./icons.jsx";
import { MAX_POMODORO_MINUTES, POMODORO_PRESETS, clampPomodoroMinutes, cleanTag, formatMinutes, parseMinutes, tagKey } from "./taskModel.js";
import { Tag } from "./TaskParts.jsx";
import { taskActions, useTags } from "./useTaskStore.js";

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

/** The group of a task: one that is in use, or a new one typed in the field. Same look and keys as the other rows. */
export function TagPicker({ tag, onPick }) {
  const tags = useTags();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef(null), trigger = useRef(null);
  const uid = useId();
  const close = () => setOpen(false);
  useAway(root, open, close);

  const typed = cleanTag(draft), key = tagKey(typed);
  const options = [
    ...tags.filter((item) => item.key.includes(key)).sort((a, b) => Number(b.key.startsWith(key)) - Number(a.key.startsWith(key))).map((item) => ({ id: item.key, value: item.tag, node: <Tag tag={item.tag} /> })),
    ...(typed && !tags.some((item) => item.key === key) ? [{ id: "+", value: typed, node: <><Plus size={13} />New tag #{typed}</> }] : []),
    ...(tag && !typed ? [{ id: "-", value: "", node: "No tag" }] : []),
  ];
  const at = Math.min(active, options.length - 1);
  const start = () => { setDraft(""); setActive(Math.max(0, tags.findIndex((item) => item.key === tagKey(tag)))); setOpen((o) => !o); };
  const done = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (option) => { if (option) onPick(option.value); done(); };
  const onKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); done(); }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive(Math.min(options.length - 1, at + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(Math.max(0, at - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); pick(options[at]); }
    else if (event.key === "Tab") setOpen(false);
  };
  return (
    <div className="tm-prop" ref={root}>
      <span className="tm-prop-cap">Tag</span>
      <button ref={trigger} type="button" className="tm-prop-trigger" aria-haspopup="listbox" aria-expanded={open} aria-label={`Tag: ${tag || "none"}. Change`} onClick={start}>
        <span className="tm-prop-value">{tag ? <Tag tag={tag} /> : <span className="tm-prop-none">No tag</span>}</span>
        <ChevronDown size={12} strokeWidth={2.4} className="tm-prop-caret" />
      </button>
      {open && (
        <div className="tm-prop-menu tm-tag-menu is-left">
          <input autoFocus value={draft} maxLength={41} placeholder={tags.length ? "Find or add a tag" : "Name of the tag"} aria-label="Find or add a tag" role="combobox" aria-expanded="true" aria-controls={`${uid}-tags`}
            aria-activedescendant={options.length ? `${uid}-tag-${at}` : undefined} autoComplete="off" enterKeyHint="done" onChange={(event) => { setDraft(event.target.value); setActive(0); }} onKeyDown={onKeyDown} />
          <ul role="listbox" id={`${uid}-tags`} aria-label="Tags">
            {options.map((option, i) => (
              <li key={option.id} id={`${uid}-tag-${i}`} role="option" aria-selected={option.id === tagKey(tag)} className={i === at ? "is-active" : ""}
                onMouseEnter={() => setActive(i)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(option)}>
                <span className="tm-prop-opt">{option.node}</span>
                {option.id === tagKey(tag) && <Check size={13} strokeWidth={3} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** How long to work: 15, 25, 45 or 60 minutes, another length ("90", "2h", "1h 30m"), or a stopwatch that counts up. `slim` has an icon for the stopwatch; during a break there is none, it would end the break. */
export function TimerLength({ timer, disabled = false, slim = false, stopwatch = true }) {
  const pomodoro = timer.mode === "Pomodoro", minutes = timer.pomodoroMinutes;
  const other = pomodoro && !POMODORO_PRESETS.includes(minutes) ? formatMinutes(minutes) : "";
  const [draft, setDraft] = useState(other);
  useEffect(() => setDraft(other), [other]);
  const commit = () => {
    const typed = draft === other ? null : parseMinutes(draft);
    if (typed) taskActions.pickTimerLength(clampPomodoroMinutes(typed));
    setDraft(other);
  };
  return (
    <div className={slim ? "tm-length is-slim" : "tm-length"} role="group" aria-label="Timer length" title={disabled ? "The timer is busy on another task" : undefined}>
      {POMODORO_PRESETS.map((length) => (
        <button key={length} type="button" aria-label={`${length} minutes`} aria-pressed={pomodoro && length === minutes} disabled={disabled} onClick={() => taskActions.pickTimerLength(length)}>{length}</button>
      ))}
      <input className={other ? "is-on" : ""} maxLength={12} placeholder={slim ? "2h" : "or 2h"} autoComplete="off" enterKeyHint="done" title="Another length, like 90, 2h or 1h 30m" value={draft} disabled={disabled}
        aria-label={`Another length, like 90, 2h or 1h 30m, up to ${MAX_POMODORO_MINUTES / 60} hours`}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } if (e.key === "Escape" && draft !== other) { e.stopPropagation(); setDraft(other); } }} />
      {stopwatch && <button type="button" aria-pressed={!pomodoro} disabled={disabled} aria-label={slim ? "Stopwatch" : undefined} title={slim ? "Stopwatch: counts up" : undefined} onClick={() => taskActions.pickTimerLength("Stopwatch")}>{slim ? <BarIcon name="stopwatch" size={17} /> : "Stopwatch"}</button>}
    </div>
  );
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
        <Plus size={12} strokeWidth={2.4} /> Add a task
      </button>
      {open && (
        <ul className="tm-link-menu" role="listbox" aria-label="Tasks this one can wait for"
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

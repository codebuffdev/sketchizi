import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "./icons.jsx";
import FocusButton from "./FocusButton.jsx";
import { CheckCircle } from "./TaskParts.jsx";
import { MAX_TITLE_LENGTH, NO_BLOCKERS, PRIORITIES, formatBlockerNames, localDateString, parseQuickAdd } from "./taskModel.js";
import { isTimed } from "./taskTimer.js";
import { taskActions, useTaskStore } from "./useTaskStore.js";
import { isLate } from "./weekModel.js";

function DayAdd({ date, label, onAdd }) {
  const [draft, setDraft] = useState("");
  const submit = (event) => {
    event.preventDefault();
    if (!draft.trim()) return;
    // The column says which day: "today" or "tomorrow" typed here stays part of the title.
    onAdd({ ...parseQuickAdd(draft, 2, { days: false }), dueDate: date });
    setDraft("");
  };
  return (
    <form className="tm-day-add" onSubmit={submit}>
      <input className="sketchizi-quick-input" value={draft} maxLength={MAX_TITLE_LENGTH} onChange={(event) => setDraft(event.target.value)}
        placeholder="+ Add" aria-label={label} title="Start with a time, like 14:00. p0 makes it the main task." enterKeyHint="done" autoComplete="off" />
    </form>
  );
}

function WeekTask({ task, blockers, focused, dragging, now, onFocus, onOpen, onTicked, onDrag }) {
  const done = task.status === "DONE";
  const running = useTaskStore((s) => isTimed(s.timer, task.id));
  const { name } = PRIORITIES[task.priority];
  return (
    <li className={`tm-week-task is-p${task.priority}${blockers.length ? " is-blocked" : ""}${running ? " is-running" : ""}${done ? " is-done" : ""}${focused ? " is-focused" : ""}${dragging ? " is-dragging" : ""}`}
      data-task-id={task.id} draggable
      onDragStart={(event) => { event.dataTransfer.setData("text/plain", task.id); event.dataTransfer.effectAllowed = "move"; onDrag(task.id); }}
      onDragEnd={() => onDrag(null)}>
      <CheckCircle done={done} label={`Mark ${task.title} ${done ? "incomplete" : "complete"}`} onToggle={() => { onTicked(task); taskActions.toggleDone(task.id); }}
        locked={blockers.length > 0} lockedHint={`Blocked by: ${formatBlockerNames(blockers)}`} hint={`${name} priority`} />
      <button type="button" className="tm-week-title" onClick={() => { onFocus(task.id); onOpen(task.id); }}>{task.title}</button>
      {task.priority < 2 && <span className="tm-sr">{name.toLowerCase()} priority</span>}
      {task.timeSlot && <time>{task.timeSlot}</time>}
      {isLate(task, now) && <button type="button" className="tm-week-today" aria-label={`Move ${task.title} to today`} onClick={() => taskActions.setDueDate(task.id, localDateString(now))}>→ Today</button>}
      {(!blockers.length || running) && <FocusButton task={task} />}
    </li>
  );
}

/** The same tasks as List and Board, by day. Dragging a task to a day, or adding one under it, sets its date. */
export function WeekView({ plan, now, blockerMap, focusId, onFocus, onOpen, onAdd, onStep, onThisWeek, onTicked }) {
  const [dragId, setDragId] = useState(null);
  const [over, setOver] = useState(null);
  const [picked, setPicked] = useState(null);   // the one day a phone shows
  const shown = (plan.days.find((day) => day.date === picked) || plan.days.find((day) => day.isToday) || plan.days[0]).date;

  const dropZone = (date) => ({
    onDragOver: (event) => { if (!dragId) return; event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (over !== date) setOver(date); },
    onDragLeave: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOver(null); },
    onDrop: (event) => { if (!dragId) return; event.preventDefault(); taskActions.setDueDate(dragId, date); setOver(null); setDragId(null); },
  });
  const row = (task) => (
    <WeekTask key={task.id} task={task} now={now} blockers={blockerMap.get(task.id) || NO_BLOCKERS} focused={focusId === task.id} dragging={dragId === task.id}
      onFocus={onFocus} onOpen={onOpen} onTicked={onTicked} onDrag={(id) => { setDragId(id); if (!id) setOver(null); }} />
  );
  const { left } = plan;

  return (
    <div className="tm-week">
      <div className="tm-week-bar">
        <button type="button" className="tm-icon-btn" aria-label="Week before" onClick={() => onStep(-1)}><ChevronLeft size={16} /></button>
        <h2 aria-live="polite">{plan.label}</h2>
        <button type="button" className="tm-icon-btn" aria-label="Week after" onClick={() => onStep(1)}><ChevronRight size={16} /></button>
        {!plan.isThisWeek && <button type="button" className="tm-btn" onClick={onThisWeek}>This week</button>}
        {plan.isThisWeek && left.length > 0 && (
          <span className="tm-week-left">{left.length} left from before
            <button type="button" className="tm-btn" onClick={() => taskActions.moveToDate(left.map((task) => task.id), localDateString(now))}>Move to today</button>
          </span>
        )}
      </div>
      <div className="tm-week-strip" role="group" aria-label="Day">
        {plan.days.map((day) => (
          <button key={day.date} type="button" aria-label={`${day.name} ${day.label}`} aria-pressed={day.date === shown} className={day.isToday ? "is-today" : ""} onClick={() => setPicked(day.date)}>
            <span>{day.short}</span><strong>{day.number}</strong>
          </button>
        ))}
      </div>
      <div className="tm-week-days">
        {plan.days.map((day) => (
          <section key={day.date} aria-label={`${day.name} ${day.label}`} {...dropZone(day.date)}
            className={`tm-day${day.isToday ? " is-today" : ""}${day.date < localDateString(now) ? " is-past" : ""}${over === day.date ? " is-over" : ""}${day.date === shown ? " is-shown" : ""}`}>
            <header><strong>{day.name}</strong><span>{day.label}</span></header>
            <ul>{day.tasks.map(row)}</ul>
            <DayAdd date={day.date} label={`Add for ${day.name}`} onAdd={onAdd} />
          </section>
        ))}
      </div>
      <section className={`tm-anyday${over === "" ? " is-over" : ""}`} aria-label="Any day" {...dropZone("")}>
        <strong>Any day</strong>
        <ul>{plan.anyDay.map(row)}</ul>
        <DayAdd date="" label="Add for any day" onAdd={onAdd} />
      </section>
    </div>
  );
}

import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "./icons.jsx";
import FocusButton from "./FocusButton.jsx";
import { CheckCircle } from "./TaskParts.jsx";
import { TaskFacts } from "./TaskViews.jsx";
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

function WeekTask({ task, blockers, day = false, focused, dragging, now, onFocus, onOpen, onTicked, onDrag }) {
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
      <TaskFacts task={task} blockers={blockers} day={day} />
      {!done && (isLate(task, now) || !task.dueDate) && <button type="button" className={`tm-week-today${task.dueDate ? "" : " is-quiet"}`} aria-label={`Move ${task.title} to today`} onClick={() => taskActions.setDueDate(task.id, localDateString(now))}>→ Today</button>}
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
  const row = (task, day) => (
    <WeekTask key={task.id} task={task} day={day === true} now={now} blockers={blockerMap.get(task.id) || NO_BLOCKERS} focused={focusId === task.id} dragging={dragId === task.id}
      onFocus={onFocus} onOpen={onOpen} onTicked={onTicked} onDrag={(id) => { setDragId(id); if (!id) setOver(null); }} />
  );
  const left = plan.isThisWeek ? plan.left : [];
  const today = localDateString(now);
  // Past days with nothing on them fold to a strip, and today gets the most room. Saturday and Sunday share a column.
  const isThin = (day, index) => index < 5 && day.date < today && !day.tasks.length;
  const columns = plan.days.slice(0, 6).map((day, index) => (isThin(day, index) ? "40px" : day.isToday || (index === 5 && plan.days[6].isToday) ? "minmax(0, 1.5fr)" : "minmax(0, 1fr)")).join(" ");

  return (
    <div className="tm-week">
      <div className="tm-week-bar">
        <button type="button" className="tm-icon-btn" aria-label="Week before" onClick={() => onStep(-1)}><ChevronLeft size={16} /></button>
        <h2 aria-live="polite">{plan.label}</h2>
        <button type="button" className="tm-icon-btn" aria-label="Week after" onClick={() => onStep(1)}><ChevronRight size={16} /></button>
        {!plan.isThisWeek && <button type="button" className="tm-btn" onClick={onThisWeek}>This week</button>}
      </div>
      <div className="tm-week-strip" role="group" aria-label="Day">
        {plan.days.map((day) => (
          <button key={day.date} type="button" aria-label={`${day.name} ${day.label}`} aria-pressed={day.date === shown} className={day.isToday ? "is-today" : ""} onClick={() => setPicked(day.date)}>
            <span>{day.short}</span><strong>{day.number}</strong>
          </button>
        ))}
      </div>
      <div className="tm-week-days" style={{ "--week-columns": columns }}>
        {plan.days.map((day, index) => (
          <section key={day.date} aria-label={`${day.name} ${day.label}`} {...dropZone(day.date)}
            className={`tm-day${day.isToday ? " is-today" : ""}${day.date < today ? " is-past" : ""}${isThin(day, index) ? " is-thin" : ""}${over === day.date ? " is-over" : ""}${day.date === shown ? " is-shown" : ""}`}>
            <header><strong>{day.name}</strong><span>{day.label}</span></header>
            <ul>{day.tasks.map((task) => row(task))}</ul>
            <DayAdd date={day.date} label={`Add for ${day.name}`} onAdd={onAdd} />
          </section>
        ))}
      </div>
      <aside className="tm-week-side">
        {left.length > 0 && (
          <section className="tm-week-left" aria-label="From before">
            <header><strong>From before</strong><em>{left.length}</em>
              {left.length > 1 && <button type="button" className="tm-btn" onClick={() => taskActions.moveToDate(left.map((task) => task.id), today)}>Move to today</button>}
            </header>
            <ul>{left.map((task) => row(task, true))}</ul>
          </section>
        )}
        <section className={`tm-anyday${over === "" ? " is-over" : ""}`} aria-label="Any day" {...dropZone("")}>
          <header><strong>Any day</strong>{plan.anyDay.length > 0 && <em>{plan.anyDay.length}</em>}</header>
          <ul>{plan.anyDay.map((task) => row(task))}</ul>
          <DayAdd date="" label="Add for any day" onAdd={onAdd} />
        </section>
      </aside>
    </div>
  );
}

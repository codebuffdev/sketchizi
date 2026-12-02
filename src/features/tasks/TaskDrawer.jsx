import React, { useEffect, useRef, useState } from "react";
import { Lock, Pause, Play, Plus, Trash2, X } from "./icons.jsx";
import { CanvasPill, CheckCircle, PomodoroDurationPicker, PortalLayer, PriorityDropdown } from "./TaskParts.jsx";
import {
  MAX_TITLE_LENGTH, STATUSES, STATUS_LABELS, formatBlockerNames, formatClock, formatMinutes, localDateString,
} from "./taskModel.js";
import { timerDisplayMs } from "./taskTimer.js";
import { taskActions, useBlockers, useNow, useTaskStore } from "./useTaskStore.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default function TaskDrawer({ task, tasks, edges, onClose, onOpenCanvas }) {
  const timer = useTaskStore((s) => s.timer);
  const autoStartNext = useTaskStore((s) => s.prefs.autoStartNext);
  const active = timer.taskId === task.id;
  const running = active && timer.running;
  const now = useNow(running);
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [subDraft, setSubDraft] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const notesTimer = useRef(null);
  const pendingNotes = useRef(null); // {id, value} waiting to be saved

  const flushNotes = () => {
    clearTimeout(notesTimer.current);
    const pending = pendingNotes.current;
    pendingNotes.current = null;
    if (pending) taskActions.setNotes(pending.id, pending.value);
  };

  // Re-sync local drafts when a different task is opened; save any pending edit for the old one first.
  useEffect(() => {
    setTitle(task.title); setNotes(task.notes); setSubDraft(""); setConfirmDelete(false);
    return flushNotes;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);
  useEffect(() => { if (document.activeElement?.id !== "tm-drawer-title") setTitle(task.title); }, [task.title]);

  const commitTitle = () => {
    const next = title.replace(/\s+/g, " ").trim();
    if (next && next !== task.title) taskActions.renameTask(task.id, next);
    else setTitle(task.title);
  };
  const onNotes = (value) => {
    setNotes(value);
    pendingNotes.current = { id: task.id, value };
    clearTimeout(notesTimer.current);
    notesTimer.current = setTimeout(flushNotes, 350);
  };
  const addSub = (event) => { event.preventDefault(); taskActions.addSubtask(task.id, subDraft); setSubDraft(""); };

  const otherTimerBusy = timer.taskId && timer.taskId !== task.id && (timer.running || timer.elapsedMs > 0);
  const shown = active ? formatClock(timerDisplayMs(timer, now)) : formatClock(timer.mode === "Pomodoro" ? timer.pomodoroMinutes * 60000 : 0);
  const blockers = useBlockers(task.id);
  const blockedHint = blockers.length ? `Blocked by: ${formatBlockerNames(blockers)}` : "";
  const incoming = edges.filter((e) => e.to === task.id);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const done = task.status === "DONE";
  const dueSelect = task.dueDate === "Today" || task.dueDate === "Tomorrow" ? task.dueDate : ISO.test(task.dueDate) ? "custom" : "";

  return (
    <PortalLayer>
      <div className="tm-scrim" onClick={() => { flushNotes(); onClose(); }} aria-hidden="true" />
      <aside className="tm-drawer" role="dialog" aria-label="Task inspector" aria-modal="false">
        <header className="tm-drawer-head">
          <span className="tm-eyebrow">Task inspector</span>
          <button type="button" className="tm-icon-btn" onClick={() => { flushNotes(); onClose(); }} aria-label="Close inspector"><X size={16} /></button>
        </header>
        <div className="tm-drawer-body">
          <div className="tm-drawer-title-row">
            <CheckCircle done={done} label={done ? "Mark incomplete" : "Mark complete"} onToggle={() => taskActions.toggleDone(task.id)}
              locked={blockers.length > 0} lockedHint={blockedHint} />
            <input id="tm-drawer-title" className="tm-input tm-drawer-title" value={title} maxLength={MAX_TITLE_LENGTH} aria-label="Task title"
              onChange={(e) => setTitle(e.target.value)} onBlur={commitTitle}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTitle(task.title); e.currentTarget.blur(); e.stopPropagation(); } }} />
          </div>
          {task.linkedCanvas && <div className="tm-drawer-link"><CanvasPill link={task.linkedCanvas} onOpen={onOpenCanvas} /></div>}
          {blockers.length > 0 && <p className="tm-drawer-warn">{blockedHint}</p>}

          <section className={`tm-timer-card${running ? " is-running" : ""}`} aria-label="Focus timer">
            <div className="tm-seg" role="group" aria-label="Timer mode">
              {["Pomodoro", "Stopwatch"].map((mode) => (
                <button key={mode} type="button" className={timer.mode === mode ? "is-active" : ""} aria-pressed={timer.mode === mode}
                  disabled={Boolean(otherTimerBusy)} title={otherTimerBusy ? "The timer is busy on another task" : undefined}
                  onClick={() => taskActions.setTimerMode(mode)}>{mode === "Pomodoro" ? `Pomodoro ${timer.pomodoroMinutes}m` : "Stopwatch"}</button>
              ))}
            </div>
            {timer.mode === "Pomodoro" && (
              <PomodoroDurationPicker minutes={timer.pomodoroMinutes} disabled={Boolean(otherTimerBusy)} onChange={taskActions.setPomodoroMinutes} />
            )}
            <div className="tm-timer-row">
              <span className="tm-timer-time">{shown}</span>
              <button type="button" className={`tm-btn${running ? "" : " is-primary"}${blockers.length ? " is-blocked" : ""}`} disabled={done}
                aria-disabled={blockers.length > 0 || undefined} title={blockedHint || undefined} onClick={() => taskActions.toggleTimer(task.id)}>
                {running ? <><Pause size={13} fill="currentColor" /> Pause</>
                  : blockers.length ? <><Lock size={13} /> Blocked</>
                    : <><Play size={13} fill="currentColor" /> {active ? "Resume" : "Start"}</>}
              </button>
              {active && <button type="button" className="tm-btn" onClick={() => taskActions.resetTimer()}>Reset</button>}
            </div>
            <label className="tm-autonext" title="When you finish the task on the timer, start the task it unlocks automatically">
              <input type="checkbox" checked={autoStartNext} onChange={(e) => taskActions.setAutoStartNext(e.target.checked)} />
              <span>Auto-start next task</span>
            </label>
            <dl className="tm-stats">
              <div><dt>Focus logged</dt><dd>{formatMinutes(task.focusMinutes)}</dd></div>
              <div><dt>Pomodoros</dt><dd>{task.pomodorosCompleted}</dd></div>
              <div><dt>Sessions</dt><dd>{task.sessions.length}</dd></div>
            </dl>
          </section>

          <div className="tm-fields">
            <label><span>Status</span>
              <select className="tm-input" value={task.status} onChange={(e) => taskActions.setStatus(task.id, e.target.value)}>
                {STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
              </select>
            </label>
            <div className="tm-field"><span>Priority</span>
              <PriorityDropdown variant="field" value={task.priority} onChange={(p) => taskActions.setPriority(task.id, p)} />
            </div>
            <label><span>Due</span>
              <select className="tm-input" value={dueSelect} onChange={(e) => taskActions.setDueDate(task.id, e.target.value === "custom" ? localDateString() : e.target.value)}>
                <option value="">None</option><option value="Today">Today</option><option value="Tomorrow">Tomorrow</option><option value="custom">Pick a date…</option>
              </select>
            </label>
            {dueSelect === "custom" && (
              <label><span>Date</span><input type="date" className="tm-input" value={task.dueDate} onChange={(e) => taskActions.setDueDate(task.id, e.target.value)} /></label>
            )}
          </div>

          <section className="tm-section">
            <h3>Subtasks <em>{task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}</em></h3>
            <ul className="tm-sub-edit">
              {task.subtasks.map((sub) => (
                <li key={sub.id}>
                  <CheckCircle done={sub.done} label={`Mark subtask ${sub.title} ${sub.done ? "incomplete" : "complete"}`} onToggle={() => taskActions.toggleSubtask(task.id, sub.id)} />
                  <span className={sub.done ? "is-done" : ""}>{sub.title}</span>
                  <button type="button" className="tm-icon-btn is-subtle" aria-label={`Delete subtask ${sub.title}`} onClick={() => taskActions.deleteSubtask(task.id, sub.id)}><X size={13} /></button>
                </li>
              ))}
            </ul>
            <form className="tm-inline-add" onSubmit={addSub}>
              <input className="tm-input" value={subDraft} onChange={(e) => setSubDraft(e.target.value)} placeholder="Add a subtask…" aria-label="New subtask" maxLength={200} />
              <button type="submit" className="tm-icon-btn" disabled={!subDraft.trim()} aria-label="Add subtask"><Plus size={15} /></button>
            </form>
          </section>

          {incoming.length > 0 && (
            <section className="tm-section">
              <h3>Depends on</h3>
              <ul className="tm-dep-list">
                {incoming.map((edge) => {
                  const up = byId.get(edge.from);
                  return up ? (
                    <li key={edge.id}>
                      <span className={up.status === "DONE" ? "is-done" : ""}>{up.title}</span>
                      <button type="button" className="tm-icon-btn is-subtle" aria-label={`Remove dependency on ${up.title}`}
                        onClick={() => taskActions.removeEdge(edge.id)}><X size={13} /></button>
                    </li>
                  ) : null;
                })}
              </ul>
            </section>
          )}

          <section className="tm-section">
            <h3>Technical notes</h3>
            <textarea className="tm-input tm-notes" rows={6} value={notes} onChange={(e) => onNotes(e.target.value)} onBlur={flushNotes}
              placeholder="Design decisions, links, commands…" aria-label="Technical notes" spellCheck />
          </section>

          {task.sessions.length > 0 && (
            <section className="tm-section">
              <h3>Recent sessions</h3>
              <ul className="tm-sessions">
                {task.sessions.slice(-5).reverse().map((s) => (
                  <li key={s.id}><span>{new Date(s.date).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span><span>{s.mode}</span><strong>{formatMinutes(s.duration)}</strong></li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <footer className="tm-drawer-foot">
          {confirmDelete ? (
            <>
              <span className="tm-confirm-text">Delete this task and its dependencies?</span>
              <button type="button" className="tm-btn" onClick={() => setConfirmDelete(false)}>Cancel</button>
              <button type="button" className="tm-btn is-danger" onClick={() => { taskActions.deleteTask(task.id); onClose(); }}>Delete</button>
            </>
          ) : (
            <button type="button" className="tm-btn is-danger-ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={14} /> Delete task</button>
          )}
        </footer>
      </aside>
    </PortalLayer>
  );
}

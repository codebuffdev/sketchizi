import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Lock, Pause, Play, Plus, RotateCcw, Trash2, X } from "./icons.jsx";
import { CanvasPill, CheckCircle, PortalLayer, PriorityBadge } from "./TaskParts.jsx";
import { DurationPresets, EditableReadout, LinkBlockerMenu, PropPopover } from "./TaskInspectorParts.jsx";
import {
  MAX_TITLE_LENGTH, PRIORITIES, STATUSES, eligibleBlockers, formatBlockerNames, formatClock, formatDue, formatMinutes, localDateString, nextWeekDate, shortTitle,
} from "./taskModel.js";
import { timerDisplayMs } from "./taskTimer.js";
import { taskActions, useBlockers, useNow, useTaskStore } from "./useTaskStore.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_NAMES = { TODO: "To Do", IN_PROGRESS: "In Progress", DONE: "Done" };
const dot = (status) => <i className={`tm-dot is-${status.toLowerCase()}`} aria-hidden="true" />;
const DUE_OPTIONS = [
  { key: "", label: "None" }, { key: "Today", label: "Today" }, { key: "Tomorrow", label: "Tomorrow" },
  { key: "week", label: "Next Week" }, { key: "custom", label: "Pick a date…" },
];

export default function TaskDrawer({ task, tasks, edges, onClose, onOpenCanvas, onOpenTask }) {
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
  const notesRef = useRef(null);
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
  // Notes grow with their content (84px floor, capped so the drawer body still scrolls).
  useLayoutEffect(() => {
    const el = notesRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(360, Math.max(84, el.scrollHeight))}px`;
  }, [notes, task.id]);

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

  const otherTimerBusy = Boolean(timer.taskId && timer.taskId !== task.id && (timer.running || timer.elapsedMs > 0));
  const pomodoro = timer.mode === "Pomodoro";
  const shown = active ? formatClock(timerDisplayMs(timer, now)) : formatClock(pomodoro ? timer.pomodoroMinutes * 60000 : 0);
  const blockers = useBlockers(task.id);
  const blocked = blockers.length > 0;
  const blockedHint = blocked ? `Blocked by: ${formatBlockerNames(blockers)}` : "";
  const incoming = edges.filter((e) => e.to === task.id);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const candidates = eligibleBlockers(tasks, edges, task.id).sort((a, b) => Number(a.status === "DONE") - Number(b.status === "DONE"));
  const done = task.status === "DONE";
  const idle = !running && (!active || timer.elapsedMs === 0);
  const dueWord = formatDue(task.dueDate);
  const dueKey = dueWord === "Today" || dueWord === "Tomorrow" ? dueWord : ISO.test(task.dueDate) ? (task.dueDate === nextWeekDate() ? "week" : "custom") : "";
  const pickDue = (key) => {
    if (key === "custom") taskActions.setDueDate(task.id, ISO.test(task.dueDate) ? task.dueDate : localDateString());
    else taskActions.setDueDate(task.id, key === "week" ? nextWeekDate() : key);
  };

  return (
    <PortalLayer>
      <div className="tm-scrim" onClick={() => { flushNotes(); onClose(); }} aria-hidden="true" />
      <aside className="tm-drawer" role="dialog" aria-label="Task inspector" aria-modal="false">
        <header className="tm-drawer-head">
          <span className="tm-eyebrow">Task inspector</span>
          <button type="button" className="tm-icon-btn" onClick={() => { flushNotes(); onClose(); }} aria-label="Close inspector"><X size={16} /></button>
        </header>
        <div className="tm-drawer-body">
          <div className="tm-drawer-titleblock">
            <div className="tm-drawer-title-row">
              <CheckCircle done={done} label={done ? "Mark incomplete" : "Mark complete"} onToggle={() => taskActions.toggleDone(task.id)}
                locked={blocked} lockedHint={blockedHint} />
              <input id="tm-drawer-title" className="tm-title-input" value={title} maxLength={MAX_TITLE_LENGTH} aria-label="Task title"
                onChange={(e) => setTitle(e.target.value)} onBlur={commitTitle}
                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTitle(task.title); e.currentTarget.blur(); e.stopPropagation(); } }} />
            </div>
            {blocked && (
              <p className="tm-blocker-chip" role="status">
                <Lock size={11} strokeWidth={2.4} />
                <span>Blocked by</span>
                {blockers.map((b, i) => (
                  <React.Fragment key={b.id}>
                    {i > 0 && <span aria-hidden="true">,</span>}
                    <button type="button" className="tm-blocker-jump" title={`Open ${b.title}`} onClick={() => onOpenTask?.(b.id)}>{shortTitle(b.title, 28)}</button>
                  </React.Fragment>
                ))}
                <span aria-hidden="true">→</span>
              </p>
            )}
          </div>
          {task.linkedCanvas && <div className="tm-drawer-link"><CanvasPill link={task.linkedCanvas} onOpen={onOpenCanvas} /></div>}

          <section className={`tm-timer-card${running ? " is-running" : ""}`} aria-label="Focus timer">
            <div className="tm-timer-head">
              <div className="tm-seg" role="group" aria-label="Timer mode">
                {["Pomodoro", "Stopwatch"].map((mode) => (
                  <button key={mode} type="button" className={timer.mode === mode ? "is-active" : ""} aria-pressed={timer.mode === mode}
                    disabled={otherTimerBusy} title={otherTimerBusy ? "The timer is busy on another task" : undefined}
                    onClick={() => taskActions.setTimerMode(mode)}>{mode}</button>
                ))}
              </div>
              {pomodoro && <DurationPresets minutes={timer.pomodoroMinutes} disabled={otherTimerBusy} onChange={taskActions.setPomodoroMinutes} />}
            </div>
            <div className="tm-timer-row">
              <EditableReadout shown={shown} minutes={timer.pomodoroMinutes} editable={pomodoro && idle && !otherTimerBusy && !done} onCommit={taskActions.setPomodoroMinutes} />
              {active && (running || timer.elapsedMs > 0) && (
                <button type="button" className="tm-icon-btn" aria-label="Reset timer" title="Reset" onClick={() => taskActions.resetTimer()}><RotateCcw size={14} /></button>
              )}
              <button type="button" className={`tm-go${running ? " is-running" : ""}${blocked ? " is-blocked" : ""}`} disabled={done}
                aria-disabled={blocked || undefined} title={blockedHint || undefined} onClick={() => taskActions.toggleTimer(task.id)}>
                {running ? <><Pause size={13} fill="currentColor" /> Pause</>
                  : blocked ? <><Lock size={13} /> Blocked</>
                    : <><Play size={13} fill="currentColor" /> {active && timer.elapsedMs > 0 ? "Resume" : "Start"}</>}
              </button>
            </div>
            <div className="tm-timer-meta">
              <span>{formatMinutes(task.focusMinutes)} logged · {task.sessions.length} {task.sessions.length === 1 ? "session" : "sessions"}</span>
              <label className="tm-autonext" title="When you finish the task on the timer, start the task it unlocks automatically">
                <input type="checkbox" checked={autoStartNext} onChange={(e) => taskActions.setAutoStartNext(e.target.checked)} />
                <span>Auto-start next</span>
              </label>
            </div>
          </section>

          <div className="tm-props">
            <PropPopover caption="Status" value={task.status} onPick={(s) => taskActions.setStatus(task.id, s)}
              options={STATUSES.map((s) => ({ key: s, label: STATUS_NAMES[s], node: <>{dot(s)}{STATUS_NAMES[s]}</> }))}
              trigger={<>{dot(task.status)}{STATUS_NAMES[task.status]}</>} />
            <PropPopover caption="Priority" value={task.priority} onPick={(p) => taskActions.setPriority(task.id, p)} align="center"
              options={PRIORITIES.map((p) => ({ key: p.value, label: `${p.label} ${p.name}`, node: <PriorityBadge priority={p.value} showName /> }))}
              trigger={<PriorityBadge priority={task.priority} />} />
            <PropPopover caption="Due" value={dueKey} onPick={pickDue} align="right"
              options={DUE_OPTIONS} trigger={task.dueDate ? dueWord : <span className="tm-prop-none">None</span>} />
          </div>
          {ISO.test(task.dueDate) && (
            <input type="date" className="tm-date-input" aria-label="Due date" value={task.dueDate} onChange={(e) => e.target.value && taskActions.setDueDate(task.id, e.target.value)} />
          )}

          <section className="tm-section">
            <h3>
              <span>Depends on</span>
              <LinkBlockerMenu candidates={candidates} onLink={(from) => taskActions.connect(from, task.id)} />
            </h3>
            {incoming.length === 0 ? <p className="tm-muted-line">Nothing blocks this task.</p> : (
              <ul className="tm-dep-pills">
                {incoming.map((edge) => {
                  const up = byId.get(edge.from);
                  if (!up) return null;
                  const upDone = up.status === "DONE";
                  return (
                    <li key={edge.id} className={`tm-dep-pill${upDone ? " is-done" : ""}`}>
                      {upDone && <Check size={11} strokeWidth={3} />}
                      <button type="button" className="tm-dep-name" title={`Open ${up.title}`} onClick={() => onOpenTask?.(up.id)}>{shortTitle(up.title, 30)}</button>
                      <button type="button" className="tm-dep-x" aria-label={`Remove dependency on ${up.title}`} onClick={() => taskActions.removeEdge(edge.id)}><X size={11} strokeWidth={2.6} /></button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="tm-section">
            <h3><span>Subtasks</span> <em>{task.subtasks.filter((s) => s.done).length}/{task.subtasks.length}</em></h3>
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
              <input className="tm-sub-input" value={subDraft} onChange={(e) => setSubDraft(e.target.value)} placeholder="Add a subtask..." aria-label="New subtask" maxLength={200} />
              <button type="submit" className="tm-icon-btn" disabled={!subDraft.trim()} aria-label="Add subtask"><Plus size={15} /></button>
            </form>
          </section>

          <section className="tm-section">
            <h3><span>Technical notes</span></h3>
            <textarea ref={notesRef} className="tm-notes-area" rows={3} value={notes} onChange={(e) => onNotes(e.target.value)} onBlur={flushNotes}
              placeholder="Design decisions, links, commands…" aria-label="Technical notes" spellCheck />
          </section>

          {task.sessions.length > 0 && (
            <section className="tm-section">
              <h3><span>Recent sessions</span></h3>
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

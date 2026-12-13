import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Infinity as InfinityIcon, Pause, Play, RotateCcw, Search, X } from "./icons.jsx";
import { DueLabel, PomodoroDurationPicker, PortalLayer, PriorityBadge } from "./TaskParts.jsx";
import { STATUS_LABELS, formatClock, formatMinutes, searchTasks } from "./taskModel.js";
import { timerDisplayMs, timerProgress } from "./taskTimer.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";

export function Toast({ message, action = null, onAction = null }) {
  if (!message) return null;
  return (
    <PortalLayer>
      <div className="tm-toast" role="status" aria-live="polite">
        <span>{message}</span>
        {action && <button type="button" className="tm-toast-action" onClick={() => onAction?.(action)}>{action.label}</button>}
      </div>
    </PortalLayer>
  );
}

function Modal({ label, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <PortalLayer>
      <div className="tm-modal-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className={`tm-modal${wide ? " is-wide" : ""}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref}>{children}</div>
      </div>
    </PortalLayer>
  );
}

export function CommandPalette({ tasks, onJump, onClose }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const results = useMemo(() => searchTasks(tasks, query, 8), [tasks, query]);
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${index}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [index]);
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[index]) onJump(results[index].id); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };
  return (
    <PortalLayer>
      <div className="tm-modal-scrim is-top" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="tm-palette" role="dialog" aria-modal="true" aria-label="Command palette">
          <div className="tm-palette-input">
            <Search size={16} />
            <input autoFocus className="tm-palette-field" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
              placeholder="Jump to a task…" aria-label="Search tasks" autoComplete="off" spellCheck={false}
              role="combobox" aria-expanded="true" aria-controls="tm-palette-list" aria-activedescendant={results[index] ? `tm-pal-${results[index].id}` : undefined} />
            <kbd className="tm-esc">ESC</kbd>
          </div>
          <ul id="tm-palette-list" role="listbox" ref={listRef}>
            {results.map((task, i) => {
              const done = task.status === "DONE";
              return (
                <li key={task.id} id={`tm-pal-${task.id}`} data-index={i} role="option" aria-selected={i === index} className={i === index ? "is-active" : ""}
                  onMouseMove={() => setIndex(i)} onClick={() => onJump(task.id)}>
                  <span className={`tm-pal-status${done ? " is-done" : task.status === "IN_PROGRESS" ? " is-progress" : ""}`} title={STATUS_LABELS[task.status]}>
                    {done && <Check size={10} strokeWidth={3.4} />}
                  </span>
                  <span className={`tm-pal-title${done ? " is-done" : ""}`}>{task.title}</span>
                  {task.tag && <span className="tm-tag">#{task.tag}</span>}
                  <DueLabel dueDate={task.dueDate} />
                  <PriorityBadge priority={task.priority} />
                </li>
              );
            })}
            {!results.length && <li className="tm-pal-empty">{tasks.length ? "No matching tasks" : "No tasks yet"}</li>}
          </ul>
          <footer className="tm-palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> navigate</span><span><kbd>↵</kbd> open</span></footer>
        </div>
      </div>
    </PortalLayer>
  );
}

export function MapModal({ tasks, edges, onClose }) {
  const minutes = tasks.reduce((sum, t) => sum + t.focusMinutes, 0);
  const done = tasks.filter((t) => t.status === "DONE").length;
  const stats = [
    ["Total Tasks", tasks.length, `${done} completed`],
    ["Dependency Edges", edges.length, edges.length === 1 ? "1 connection" : `${edges.length} connections`],
    ["Total Focus Minutes Logged", minutes, minutes >= 60 ? formatMinutes(minutes) : "across all sessions"],
  ];
  return (
    <Modal label="Workspace execution map" onClose={onClose}>
      <header className="tm-modal-head"><h2>Workspace Execution Map</h2><button type="button" className="tm-icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
      <div className="tm-stat-grid">
        {stats.map(([label, value, sub]) => <div key={label} className="tm-stat"><span>{label}</span><strong>{value}</strong><small>{sub}</small></div>)}
      </div>
    </Modal>
  );
}

export function CanvasPreviewModal({ link, tabName, tabExists, onJump, onClose }) {
  return (
    <Modal label="Canvas node preview" onClose={onClose}>
      <header className="tm-modal-head"><h2>Canvas node</h2><button type="button" className="tm-icon-btn" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
      <div className="tm-node-preview" aria-hidden="true">
        <div className="tm-node-preview-shape"><InfinityIcon size={16} /><strong>{link.node}</strong><small>{link.type}</small></div>
      </div>
      <p className="tm-modal-line"><span>Canvas</span><strong>{tabName || "Unknown canvas"}</strong></p>
      <p className="tm-modal-line"><span>Node</span><strong>{link.node}</strong></p>
      <div className="tm-modal-actions">
        <button type="button" className="tm-btn" onClick={onClose}>Close</button>
        <button type="button" className="tm-btn is-primary" disabled={!tabExists} onClick={onJump}>Jump to Canvas Tab</button>
      </div>
      {!tabExists && <p className="tm-modal-note">That canvas tab is no longer open.</p>}
    </Modal>
  );
}

const ZEN_SIZE = 208;
const ZEN_STROKE = 10;
const ZEN_R = (ZEN_SIZE - ZEN_STROKE) / 2;
const ZEN_C = 2 * Math.PI * ZEN_R;

/** Distraction-free full-screen timer for the active (or focused) task. */
export function ZenOverlay({ tasks, fallbackTaskId, isDarkTheme, onClose }) {
  const timer = useTaskStore((s) => s.timer);
  const task = tasks.find((t) => t.id === timer.taskId)
    || tasks.find((t) => t.id === fallbackTaskId && t.status !== "DONE")
    || tasks.find((t) => t.status !== "DONE") || null;
  const active = Boolean(task) && timer.taskId === task.id;
  const running = active && timer.running;
  const now = useNow(running);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); onClose(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const progress = active ? timerProgress(timer, now) : 0;
  const display = active ? timerDisplayMs(timer, now) : (timer.mode === "Pomodoro" ? timer.pomodoroMinutes * 60000 : 0);
  return (
    <PortalLayer>
    <div className="tm-zen" role="dialog" aria-modal="true" aria-label="Zen focus">
      <button type="button" className="tm-icon-btn tm-zen-close" onClick={onClose} aria-label="Exit Zen focus"><X size={18} /></button>
      {task ? (
        <>
          <p className="tm-zen-eyebrow">{running ? "Focusing on" : "Ready to focus on"}</p>
          <h2 className="tm-zen-title" title={task.title}>{task.title}</h2>
          <div className="tm-zen-dial" style={{ width: ZEN_SIZE, height: ZEN_SIZE }}>
            <svg width={ZEN_SIZE} height={ZEN_SIZE} viewBox={`0 0 ${ZEN_SIZE} ${ZEN_SIZE}`} aria-hidden="true">
              <circle className="tm-ring-track" cx={ZEN_SIZE / 2} cy={ZEN_SIZE / 2} r={ZEN_R} fill="none" strokeWidth={ZEN_STROKE} />
              <circle className="tm-ring-fill" cx={ZEN_SIZE / 2} cy={ZEN_SIZE / 2} r={ZEN_R} fill="none" strokeWidth={ZEN_STROKE} strokeLinecap="round"
                strokeDasharray={ZEN_C} strokeDashoffset={ZEN_C * (1 - progress)} transform={`rotate(-90 ${ZEN_SIZE / 2} ${ZEN_SIZE / 2})`} />
            </svg>
            <span className="tm-zen-time">{formatClock(display)}</span>
          </div>
          {timer.mode === "Pomodoro" && (
            <PomodoroDurationPicker minutes={timer.pomodoroMinutes} onChange={taskActions.setPomodoroMinutes} compact
              disabled={Boolean(timer.taskId && timer.taskId !== task.id)} />
          )}
          <div className="tm-zen-controls">
            <button type="button" className="tm-btn is-primary is-large" onClick={() => taskActions.toggleTimer(task.id)}>
              {running ? <><Pause size={16} fill="currentColor" /> Pause</> : <><Play size={16} fill="currentColor" /> {active ? "Resume" : "Start"}</>}
            </button>
            <button type="button" className="tm-btn is-large" onClick={() => taskActions.resetTimer()} disabled={!active}><RotateCcw size={15} /> Reset</button>
          </div>
          <p className="tm-zen-hint">{timer.mode === "Pomodoro" ? `${timer.pomodoroMinutes}-minute Pomodoro` : "Stopwatch"} · Esc to exit</p>
        </>
      ) : (
        <>
          <h2 className="tm-zen-title">Nothing to focus on</h2>
          <p className="tm-zen-hint">Add a task, then come back to start a focus session.</p>
        </>
      )}
    </div>
    </PortalLayer>
  );
}

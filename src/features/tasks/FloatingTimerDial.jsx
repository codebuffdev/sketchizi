import React, { useEffect, useRef, useState } from "react";
import { Check, Minus, Pause, Play } from "./icons.jsx";
import { formatClock } from "./taskModel.js";
import { timerDisplayMs, timerProgress } from "./taskTimer.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";

const DIAL = 88;
const POS_KEY = "sketchizi.taskManager.dialPos";
const EDGE = 8;

const clampPos = (x, y) => ({
  x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - DIAL - EDGE)),
  y: Math.min(Math.max(EDGE, y), Math.max(EDGE, window.innerHeight - DIAL - EDGE)),
});
function readPos() {
  try {
    const saved = JSON.parse(localStorage.getItem(POS_KEY) || "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return clampPos(saved.x, saved.y);
  } catch { /* fall through to default */ }
  return clampPos(window.innerWidth - DIAL - 20, window.innerHeight - DIAL - 84);
}

/** Ring + MM:SS + task title with a play/pause glyph. */
function DialFace({ size, task, timer, now, onToggle }) {
  const stroke = Math.max(4, Math.round(size * 0.05));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = timerProgress(timer, now);
  return (
    <div className={`tm-dialface${timer.running ? " is-running" : ""}`} style={{ width: size, height: size, "--d": `${size}px` }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="tm-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="tm-ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - progress)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="tm-dialface-body">
        <span className="tm-dial-time">{formatClock(timerDisplayMs(timer, now))}</span>
        <button type="button" className="tm-dial-title" onClick={(e) => { e.stopPropagation(); onToggle(); }} onPointerDown={(e) => e.stopPropagation()}
          aria-label={`${timer.running ? "Pause" : "Start"} timer for ${task.title}`}>
          {timer.running ? <Pause size={7} strokeWidth={2.6} fill="currentColor" /> : <Play size={7} strokeWidth={2.6} fill="currentColor" />}
          <span>{task.title}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * Draggable circular timer that stays on screen across every tab. Hover shows the full task
 * name in a pill above the dial and a green check (complete + log) at the bottom right.
 */
export default function FloatingTimerDial({ isDarkTheme = false }) {
  const timer = useTaskStore((s) => s.timer);
  const task = useTaskStore((s) => s.tasks.find((t) => t.id === s.timer.taskId) || null);
  const now = useNow(Boolean(task), 250);
  const [pos, setPos] = useState(() => (typeof window === "undefined" ? { x: 0, y: 0 } : readPos()));
  const [dragging, setDragging] = useState(false);
  const [touchOpen, setTouchOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const drag = useRef(null);
  const touchTimer = useRef(null);

  // Finishes a Pomodoro when its time is up, even while the user is on another tab.
  useEffect(() => {
    if (!timer.running) return undefined;
    taskActions.tick();
    const id = setInterval(() => taskActions.tick(), 500);
    return () => clearInterval(id);
  }, [timer.running, timer.taskId, timer.mode]);

  useEffect(() => {
    const onResize = () => setPos((p) => clampPos(p.x, p.y));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => () => clearTimeout(touchTimer.current), []);
  // A different task taking over the timer brings the full dial back.
  useEffect(() => { setMinimized(false); }, [timer.taskId]);

  const onPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    drag.current = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: pos.x, oy: pos.y, moved: false, touch: event.pointerType === "touch" };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.sx;
    const dy = event.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) { d.moved = true; setDragging(true); }
    setPos(clampPos(d.ox + dx, d.oy + dy));
  };
  const onPointerUp = (event) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (d.moved) {
      setPos((p) => { try { localStorage.setItem(POS_KEY, JSON.stringify(p)); } catch { /* ignore */ } return p; });
    } else if (d.touch) {
      // Touch has no hover: a tap reveals the controls for a few seconds.
      setTouchOpen(true);
      clearTimeout(touchTimer.current);
      touchTimer.current = setTimeout(() => setTouchOpen(false), 3500);
    } else if (task) {
      taskActions.toggleTimer(task.id);
    }
  };

  if (!task) return null;

  // Minimized: a tiny status chip. The tick interval above keeps running, so the countdown is unaffected.
  if (minimized) {
    return (
      <button type="button" className={`tm-theme tm-dial-chip${isDarkTheme ? " is-dark" : ""}${timer.running ? " is-running" : ""}`}
        onClick={() => setMinimized(false)} aria-label={`Restore focus timer: ${task.title}, ${formatClock(timerDisplayMs(timer, now))} ${timer.running ? "running" : "paused"}`}
        title={`${task.title} — click to restore the timer`}>
        <i className="tm-dial-chip-dot" aria-hidden="true" />
        <span>{formatClock(timerDisplayMs(timer, now))}</span>
      </button>
    );
  }

  return (
    <div
      className={`tm-dial tm-theme${isDarkTheme ? " is-dark" : ""}${dragging ? " is-dragging" : ""}${touchOpen ? " is-touch-open" : ""}`}
      style={{ left: pos.x, top: pos.y, width: DIAL, height: DIAL }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      role="group" aria-label={`Focus timer: ${task.title}`}
    >
      <div className="tm-dial-tooltip" role="tooltip">{task.title}</div>
      <DialFace size={DIAL} task={task} timer={timer} now={now} onToggle={() => taskActions.toggleTimer(task.id)} />
      <button type="button" className="tm-orbit tm-orbit-tr" onClick={(e) => { e.stopPropagation(); setMinimized(true); }}
        onPointerDown={(e) => e.stopPropagation()} aria-label="Minimize timer (keeps running)" title="Minimize — timer keeps running">
        <Minus size={12} strokeWidth={3} />
      </button>
      <button type="button" className="tm-orbit tm-orbit-br is-complete" onClick={(e) => { e.stopPropagation(); taskActions.completeActiveTask(); }}
        onPointerDown={(e) => e.stopPropagation()} aria-label="Complete task and log session" title="Complete task">
        <Check size={11} strokeWidth={3} />
      </button>
    </div>
  );
}

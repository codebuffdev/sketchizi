import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ExternalLink, Pause, Play } from "./icons.jsx";
import { formatClock } from "./taskModel.js";
import { timerDisplayMs, timerProgress } from "./taskTimer.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";
import tasksCssText from "./tasks.css?raw";

const DIAL = 88;
const POP_DIAL = 116;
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

/** Ring + MM:SS + task title. Shared by the floating dial and the pop-out window. */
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

/** Opens Document Picture-in-Picture where available, else a small popup window. */
async function openTimerWindow() {
  const pip = window.documentPictureInPicture;
  if (pip?.requestWindow) {
    try { return await pip.requestWindow({ width: 148, height: 148 }); } catch { /* fall back to a popup */ }
  }
  return window.open("", "sketchizi-focus-timer", "popup=yes,width=148,height=148,resizable=no,scrollbars=no") || null;
}

function preparePopOutDocument(win, isDarkTheme) {
  const doc = win.document;
  doc.title = "Focus timer";
  const style = doc.createElement("style");
  style.textContent = `${tasksCssText}\nhtml,body{margin:0;height:100%;overflow:hidden}body{display:grid;place-items:center}`;
  doc.head.appendChild(style);
  doc.body.className = `tm-theme tm-pop-body${isDarkTheme ? " is-dark" : ""}`;
}

function PopOutDial({ win, task, timer, now }) {
  return createPortal(
    <div className="tm-pop-dial">
      <div className="tm-pop-hit" onClick={() => taskActions.toggleTimer(task.id)} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); taskActions.toggleTimer(task.id); } }}
        aria-label={timer.running ? "Pause timer" : "Resume timer"}>
        <DialFace size={POP_DIAL} task={task} timer={timer} now={now} onToggle={() => taskActions.toggleTimer(task.id)} />
      </div>
      <button type="button" className="tm-orbit tm-pop-complete" onClick={() => taskActions.completeActiveTask()} aria-label="Complete task" title="Complete task">
        <Check size={11} strokeWidth={3} />
      </button>
    </div>,
    win.document.body,
  );
}

export default function FloatingTimerDial({ isDarkTheme = false }) {
  const timer = useTaskStore((s) => s.timer);
  const task = useTaskStore((s) => s.tasks.find((t) => t.id === s.timer.taskId) || null);
  const now = useNow(Boolean(task), 250);
  const [pos, setPos] = useState(() => (typeof window === "undefined" ? { x: 0, y: 0 } : readPos()));
  const [dragging, setDragging] = useState(false);
  const [touchOpen, setTouchOpen] = useState(false);
  const [popWin, setPopWin] = useState(null);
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

  const closePopOut = useCallback(() => {
    setPopWin((win) => {
      try { if (win && !win.closed) win.close(); } catch { /* already gone */ }
      return null;
    });
  }, []);
  useEffect(() => () => { clearTimeout(touchTimer.current); }, []);
  useEffect(() => { if (!task && popWin) closePopOut(); }, [task, popWin, closePopOut]);
  useEffect(() => {
    if (!popWin) return undefined;
    const onGone = () => setPopWin(null);
    popWin.addEventListener("pagehide", onGone);
    const poll = setInterval(() => { if (popWin.closed) onGone(); }, 1000);
    const closeWithMainWindow = () => { try { popWin.close(); } catch { /* ignore */ } };
    window.addEventListener("pagehide", closeWithMainWindow);
    return () => { clearInterval(poll); popWin.removeEventListener("pagehide", onGone); window.removeEventListener("pagehide", closeWithMainWindow); };
  }, [popWin]);

  const openPopOut = async (event) => {
    event.stopPropagation();
    if (popWin) return;
    const win = await openTimerWindow();
    if (!win) return;
    preparePopOutDocument(win, isDarkTheme);
    setPopWin(win);
  };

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
      // Touch has no hover: a tap reveals the orbit controls for a few seconds.
      setTouchOpen(true);
      clearTimeout(touchTimer.current);
      touchTimer.current = setTimeout(() => setTouchOpen(false), 3500);
    } else if (task) {
      taskActions.toggleTimer(task.id);
    }
  };

  if (!task) return null;
  if (popWin) return <PopOutDial win={popWin} task={task} timer={timer} now={now} />;

  return (
    <div
      className={`tm-dial tm-theme${isDarkTheme ? " is-dark" : ""}${dragging ? " is-dragging" : ""}${touchOpen ? " is-touch-open" : ""}`}
      style={{ left: pos.x, top: pos.y, width: DIAL, height: DIAL }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      role="group" aria-label={`Focus timer: ${task.title}`}
    >
      <div className="tm-dial-tooltip" role="tooltip">{task.title}</div>
      <DialFace size={DIAL} task={task} timer={timer} now={now} onToggle={() => taskActions.toggleTimer(task.id)} />
      <button type="button" className="tm-orbit tm-orbit-tr" onClick={openPopOut} onPointerDown={(e) => e.stopPropagation()} aria-label="Pop out timer" title="Pop out timer">
        <ExternalLink size={11} />
      </button>
      <button type="button" className="tm-orbit tm-orbit-br is-complete" onClick={(e) => { e.stopPropagation(); taskActions.completeActiveTask(); }}
        onPointerDown={(e) => e.stopPropagation()} aria-label="Complete task and log session" title="Complete task">
        <Check size={11} strokeWidth={3} />
      </button>
    </div>
  );
}

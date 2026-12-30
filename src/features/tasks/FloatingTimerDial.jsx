import React, { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Minus, Pause, Play, X } from "./icons.jsx";
import { isResting, timerProgress } from "./taskTimer.js";
import { timerWords } from "./timerWords.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";

const DIAL = 88;
const POS_KEY = "sketchizi.taskManager.dialPos";
const EDGE = 8;
const CARD_W = 236;
const CARD_FLIP_H = 176; // not enough room above the dial for the card: open it below instead
const CHIP_W = 96;
const CHIP_H = 36;
const CHIP_POS_KEY = "sketchizi.taskManager.dialChipPos";
// "Closed" must outlive this component: a new app tab/window mounts a fresh dial, and the timer (with its task)
// is persisted in the shared task store, so a dial the user closed would otherwise pop back up there.
const DISMISSED_KEY = "sketchizi.taskManager.dialDismissed";
const readDismissed = () => { try { return localStorage.getItem(DISMISSED_KEY) || ""; } catch { return ""; } };
const writeDismissed = (taskId) => {
  try { if (taskId) localStorage.setItem(DISMISSED_KEY, taskId); else localStorage.removeItem(DISMISSED_KEY); } catch { /* ignore */ }
};
const CHIP_PATH = "M48 1H78A17 17 0 0 1 78 35H18A17 17 0 0 1 18 1H48Z"; // pill perimeter, starts top-centre, runs clockwise

const clampChip = (x, y) => ({
  x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - CHIP_W - EDGE)),
  y: Math.min(Math.max(EDGE, y), Math.max(EDGE, window.innerHeight - CHIP_H - EDGE)),
});
function readChipPos() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHIP_POS_KEY) || "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return clampChip(saved.x, saved.y);
  } catch { /* fall through to default */ }
  return clampChip(window.innerWidth - CHIP_W - 16, window.innerHeight - CHIP_H - 64);
}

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
function DialFace({ size, title, timer, now, onToggle }) {
  const words = timerWords(timer, now), working = timer.running && timer.phase === "focus";
  const stroke = Math.max(4, Math.round(size * 0.05));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = timer.phase === "over" || timer.phase === "back" ? 1 : timerProgress(timer, now);
  return (
    <div className={`tm-dialface${timer.running ? " is-running" : ""}`} style={{ width: size, height: size, "--d": `${size}px` }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="tm-ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle className="tm-ring-fill" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - progress)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div className="tm-dialface-body">
        <span className="tm-dial-time">{timer.phase === "over" || timer.phase === "back" ? "00:00" : words.clock}</span>
        <button type="button" className="tm-dial-title" onClick={(e) => { e.stopPropagation(); onToggle(); }} onPointerDown={(e) => e.stopPropagation()}
          aria-label={timer.phase === "focus" ? `${timer.running ? "Pause" : "Start"} timer for ${title}` : words.next}>
          {working ? <Pause size={7} strokeWidth={2.6} fill="currentColor" /> : <Play size={7} strokeWidth={2.6} fill="currentColor" />}
          <span>{title}</span>
        </button>
      </div>
    </div>
  );
}

/**
 * The timer on a phone (elsewhere it is in the top bar, TimerPill.jsx): a draggable circle that stays across every tab. Hover (or tap on touch) opens a details card with the
 * full task name (click it to jump to the task in the Todo tab), the timer state, Pause/Resume, Done (complete + log),
 * Minimize (keeps running) and Close (pauses and hides the dial until the timer starts again).
 */
export default function FloatingTimerDial({ isDarkTheme = false, onOpenTask = null }) {
  const timer = useTaskStore((s) => s.timer);
  const task = useTaskStore((s) => s.tasks.find((t) => t.id === s.timer.taskId) || null);
  const resting = isResting(timer), ended = timer.phase === "over" || timer.phase === "back";
  const title = timer.phase === "focus" ? task?.title : timerWords(timer, 0).state;
  const now = useNow(Boolean(task) || resting, 250);
  const [pos, setPos] = useState(() => (typeof window === "undefined" ? { x: 0, y: 0 } : readPos()));
  const [dragging, setDragging] = useState(false);
  const [touchOpen, setTouchOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [dismissedId, setDismissedId] = useState(() => (typeof window === "undefined" ? "" : readDismissed()));
  const [chipPos, setChipPos] = useState(() => (typeof window === "undefined" ? { x: 0, y: 0 } : readChipPos()));
  const [chipDragging, setChipDragging] = useState(false);
  const chipDrag = useRef(null);
  const chipMoved = useRef(false);
  const drag = useRef(null);
  const touchTimer = useRef(null);

  useEffect(() => {
    const onResize = () => { setPos((p) => clampPos(p.x, p.y)); setChipPos((p) => clampChip(p.x, p.y)); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => () => clearTimeout(touchTimer.current), []);
  // A different task taking over the timer, or the timer starting again, brings the full dial back.
  // (A different task is never "dismissed", so it shows by itself; only a restart of the dismissed task clears it.)
  useEffect(() => { setMinimized(false); }, [timer.taskId]);
  useEffect(() => { if (ended) setMinimized(false); }, [ended]);
  useEffect(() => {
    if (!timer.running) return;
    writeDismissed("");
    setDismissedId("");
  }, [timer.running]);
  // Closing the dial in one tab/window hides it in the others too.
  useEffect(() => {
    const onStorage = (event) => { if (event.key === DISMISSED_KEY || event.key === null) setDismissedId(readDismissed()); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const go = () => (timer.phase === "over" ? taskActions.startBreak() : taskActions.toggleTimer(timer.taskId));
  const closed = Boolean(task) && dismissedId === task.id && !timer.running;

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
      // Touch has no hover: a tap reveals the details card for a few seconds.
      setTouchOpen(true);
      clearTimeout(touchTimer.current);
      touchTimer.current = setTimeout(() => setTouchOpen(false), 5000);
    } else if (task && !ended) {
      go();
    }
  };

  const onChipPointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    chipDrag.current = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: chipPos.x, oy: chipPos.y, moved: false };
    chipMoved.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onChipPointerMove = (event) => {
    const d = chipDrag.current;
    if (!d || d.id !== event.pointerId) return;
    const dx = event.clientX - d.sx;
    const dy = event.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) { d.moved = true; chipMoved.current = true; setChipDragging(true); }
    setChipPos(clampChip(d.ox + dx, d.oy + dy));
  };
  const onChipPointerUp = (event) => {
    const d = chipDrag.current;
    if (!d || d.id !== event.pointerId) return;
    chipDrag.current = null;
    setChipDragging(false);
    if (d.moved) setChipPos((p) => { try { localStorage.setItem(CHIP_POS_KEY, JSON.stringify(p)); } catch { /* ignore */ } return p; });
  };
  // A drag must not count as the click that restores the dial.
  const onChipClick = () => { if (chipMoved.current) { chipMoved.current = false; return; } setMinimized(false); };

  if (!(task || resting) || closed) return null;

  // Minimized: a draggable capsule. The tick interval above keeps running, so the countdown is unaffected.
  if (minimized) {
    const { clock } = timerWords(timer, now);
    return (
      <button type="button"
        className={`tm-theme tm-dial-chip${isDarkTheme ? " is-dark" : ""}${timer.running ? " is-running" : ""}${chipDragging ? " is-dragging" : ""}`}
        style={{ left: chipPos.x, top: chipPos.y, width: CHIP_W, height: CHIP_H }}
        onPointerDown={onChipPointerDown} onPointerMove={onChipPointerMove} onPointerUp={onChipPointerUp} onPointerCancel={onChipPointerUp} onClick={onChipClick}
        aria-label={`Restore focus timer: ${title}, ${clock} ${timer.running ? "running" : "paused"}`}
        title={`${title} — click to restore, drag to move`}>
        <svg className="tm-dial-chip-ring" width={CHIP_W} height={CHIP_H} viewBox={`0 0 ${CHIP_W} ${CHIP_H}`} aria-hidden="true">
          <path className="tm-ring-track" d={CHIP_PATH} fill="none" strokeWidth="2" pathLength="100" />
          <path className="tm-ring-fill" d={CHIP_PATH} fill="none" strokeWidth="2" strokeLinecap="round" pathLength="100"
            strokeDasharray="100" strokeDashoffset={100 * (1 - timerProgress(timer, now))} />
        </svg>
        <i className="tm-dial-chip-dot" aria-hidden="true" />
        <span>{clock}</span>
      </button>
    );
  }

  const { state: statusLabel, next: toggleLabel } = timerWords(timer, now);
  const viewportW = typeof window === "undefined" ? 1024 : window.innerWidth;
  const placement = pos.y >= CARD_FLIP_H + EDGE ? "above" : "below";
  // Centre the card on the dial, then keep it inside the viewport; the caret keeps pointing at the dial.
  const cardLeft = Math.min(Math.max(EDGE - pos.x, (DIAL - CARD_W) / 2), viewportW - EDGE - CARD_W - pos.x);
  const closeTimer = () => { if (timer.phase !== "focus") { taskActions.stopTimer(); return; } taskActions.pauseTimer(); writeDismissed(task.id); setDismissedId(task.id); };

  return (
    <div
      className={`tm-dial tm-theme${isDarkTheme ? " is-dark" : ""}${dragging ? " is-dragging" : ""}${touchOpen || ended ? " is-touch-open" : ""}`}
      style={{ left: pos.x, top: pos.y, width: DIAL, height: DIAL }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      role="group" aria-label={`Focus timer: ${title}`}
    >
      <DialFace size={DIAL} title={title} timer={timer} now={now} onToggle={() => (task || timer.phase === "over") && go()} />
      <div className={`tm-dialcard is-${placement}`} style={{ left: cardLeft, width: CARD_W, "--caret-x": `${DIAL / 2 - cardLeft}px` }}
        onPointerDown={(e) => e.stopPropagation()} role="group" aria-label="Focus timer details">
        <div className="tm-dialcard-head">
          <span className={`tm-dialcard-status${timer.running ? " is-running" : ""}`}>
            <i aria-hidden="true" />{statusLabel}{timer.phase === "focus" && <em>{timer.mode}</em>}
          </span>
          <button type="button" className="tm-dialcard-close" onClick={closeTimer}
            aria-label={timer.phase === "focus" ? "Close timer (pauses it)" : "Stop the timer"}>
            <X size={13} strokeWidth={2.6} />
          </button>
        </div>
        {task && <button type="button" className="tm-dialcard-title" onClick={() => onOpenTask?.(task.id)}
          aria-label={`Open task: ${task.title}`} title="Open this task in the Todo tab">
          <span>{task.title}</span><ArrowUpRight size={13} strokeWidth={2.4} />
        </button>}
        <div className="tm-dialcard-actions">
          {(task || timer.phase === "over") && <button type="button" className="tm-dialcard-btn is-primary" onClick={go}>
            {timer.phase !== "focus" ? null : timer.running ? <Pause size={11} strokeWidth={2.6} fill="currentColor" /> : <Play size={11} strokeWidth={2.6} fill="currentColor" />}
            {toggleLabel}
          </button>}
          {task && timer.phase !== "back" && <button type="button" className="tm-dialcard-btn is-complete" onClick={() => taskActions.completeActiveTask()}
            aria-label="Complete task and log session" title="Complete task and log session">
            <Check size={12} strokeWidth={3} />Done
          </button>}
          {!ended && <button type="button" className="tm-dialcard-btn is-icon" onClick={() => setMinimized(true)}
            aria-label="Minimize timer (keeps running)" title="Minimize — timer keeps running">
            <Minus size={13} strokeWidth={3} />
          </button>}
        </div>
      </div>
    </div>
  );
}

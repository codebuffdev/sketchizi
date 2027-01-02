import React, { useState } from "react";
import { BarIcon, BarPopover } from "../../components/app/barParts.jsx";
import { canFloat, closeFloat, openFloat, useFloatWindow } from "./floatWindow.js";
import { TimerLength } from "./TaskInspectorParts.jsx";
import { minutesInWords } from "./taskModel.js";
import { ROUNDS, breakMinutes, timerElapsed, timerProgress, timerRemaining, workToday } from "./taskTimer.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";
import { timerWords } from "./timerWords.js";

function Ring({ part }) {
  return (
    <svg className="ob-timer-ring" width="18" height="18" viewBox="0 0 20 20" fill="none" strokeWidth="2.6" aria-hidden="true">
      <circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="8" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - part * 100} transform="rotate(-90 10 10)" />
    </svg>
  );
}

const GLYPHS = {
  pause: <path d="M9 6.5v11M15 6.5v11" strokeWidth="2.6" />,
  play: <path d="M8.5 5.8v12.4L18.5 12z" fill="currentColor" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" />,
};
/** A round button; its name is in its tooltip. */
function RoundButton({ glyph, label, gold = false, onClick }) {
  return (
    <button type="button" className={`ob-timer-round${gold ? " is-gold" : ""}`} aria-label={label} title={label} onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{GLYPHS[glyph]}</svg>
    </button>
  );
}

/** The task on the timer: the circle ticks it off, the rest of the row opens it in Todo. */
function TaskLink({ task, onDone, onOpen }) {
  return (
    <div className="ob-timer-task">
      <button type="button" className="ob-timer-done" aria-label="Task done" title="Task done" onClick={onDone}><BarIcon name="check" size={13} /></button>
      <button type="button" className="ob-timer-link" aria-label={task.title} title={`${task.title}\nOpen this task in Todo`} onClick={onOpen}><span>{task.title}</span><BarIcon name="open" /></button>
    </div>
  );
}

/** Asks once whether the message may also show while another window is in front. Gone once it is answered. */
function OutsideNotice() {
  const [answer, setAnswer] = useState(() => globalThis.Notification?.permission);
  if (answer !== "default") return null;
  const label = "Tell me in other windows too";
  return <button type="button" className="ob-timer-tool" aria-label={label} title={label} onClick={() => Notification.requestPermission().then(setAnswer, () => setAnswer("denied"))}><BarIcon name="bell" size={17} /></button>;
}

/** Puts the timer in its small window, or takes it back. */
function FloatButton() {
  const floating = Boolean(useFloatWindow()), label = floating ? "Close the small window" : "Keep on top of other windows";
  return <button type="button" className="ob-timer-tool" aria-label={label} title={label} aria-pressed={floating} onClick={floating ? closeFloat : openFloat}><BarIcon name="float" size={17} /></button>;
}

const clockTime = (at) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** When it ends, or why it stands still. */
function timeNote(timer, words, now) {
  if (!timer.running) return words.state;
  if (timer.mode === "Stopwatch") return timer.elapsedMs ? "" : `since ${clockTime(now - timerElapsed(timer, now))}`;
  return `${timer.phase === "break" ? "Break, ends" : "ends"} ${clockTime(now + timerRemaining(timer, now))}`;
}

/** The timer in the top bar. Its panel opens by itself when the time is up. */
export default function TimerPill({ onOpenTask }) {
  const timer = useTaskStore((state) => state.timer);
  const task = useTaskStore((state) => state.tasks.find((item) => item.id === state.timer.taskId) || null);
  const event = useTaskStore((state) => state.lastEvent);
  const now = useNow(timer.running, 500);
  const words = timerWords(timer, now);
  if (!words) return null;
  const { phase } = timer, focus = phase === "focus", ended = phase === "over" || phase === "back", pomodoro = timer.mode === "Pomodoro";
  const { count } = workToday(timer, now), rounds = timer.today.count % ROUNDS || (timer.today.count && !focus ? ROUNDS : 0);
  const go = () => (phase === "over" ? taskActions.startBreak() : taskActions.toggleTimer(timer.taskId));
  const today = <span className="ob-timer-rounds" title="A long break comes after four">{Array.from({ length: ROUNDS }, (_, index) => <i key={index} className={index < rounds ? "is-full" : ""} />)}{count} today</span>;
  const tools = <span className="ob-timer-tools"><OutsideNotice />{canFloat() && <FloatButton />}</span>;
  return (
    <BarPopover name="timer" label={`Timer: ${words.clock}${task ? `, ${task.title}` : ""}`} className={`is-${phase}${ended ? " is-ended" : ""}`} panelClassName="ob-timer-panel" panelLabel="Timer"
      openOn={ended ? event : null} button={<><Ring part={ended ? 1 : timerProgress(timer, now)} /><b>{words.clock}</b>{!ended && <span>{focus ? task?.title : "Break"}</span>}</>}>
      {(close) => {
        const stop = () => { close(); taskActions.stopTimer(); };
        return <>
          {ended && <h3>{phase === "over" ? `Well done, ${minutesInWords(timer.pomodoroMinutes)}` : "The break is over"}</h3>}
          {task && <TaskLink task={task} onDone={() => { if (focus) close(); taskActions.completeActiveTask(); }} onOpen={() => { close(); onOpenTask?.(task.id); }} />}
          {ended ? (
            <div className="ob-timer-actions">
              {(phase === "over" || task) && <button type="button" className="ob-gold" onClick={() => { close(); go(); }}>{phase === "over" && <BarIcon name="cup" />}{phase === "over" ? `Start break, ${breakMinutes(timer)} min` : words.next}</button>}
              {phase === "over" && task && <button type="button" className="ob-plain" title="Skip the break" onClick={() => { close(); taskActions.startTimer(task.id); }}>Skip</button>}
              <RoundButton glyph="stop" label="Stop" onClick={stop} />
            </div>
          ) : <>
            <div className="ob-timer-main">
              <div className="ob-timer-clock" role="timer">{words.clock}</div>
              <RoundButton glyph="stop" label="Stop" onClick={stop} />
              {task && <RoundButton gold glyph={timer.running && focus ? "pause" : "play"} label={words.next} onClick={() => { if (!focus) close(); go(); }} />}
            </div>
            {pomodoro && <div className="ob-timer-bar" aria-hidden="true"><i style={{ width: `${timerProgress(timer, now) * 100}%` }} /></div>}
          </>}
          <div className="ob-timer-meta">{pomodoro ? today : <span>Stopwatch</span>}{ended ? tools : <span>{timeNote(timer, words, now)}</span>}</div>
          {!ended && <div className="ob-timer-foot"><TimerLength timer={timer} slim stopwatch={focus} />{tools}</div>}
        </>;
      }}
    </BarPopover>
  );
}

import React, { useState } from "react";
import { BarIcon, BarPopover, SwitchRow } from "../../components/app/barParts.jsx";
import { canFloat, closeFloat, openFloat, setFloatsOnStart, useFloatWindow, useFloatsOnStart } from "./floatWindow.js";
import { TimerLength } from "./TaskInspectorParts.jsx";
import { minutesInWords } from "./taskModel.js";
import { ROUNDS, timerProgress, workToday } from "./taskTimer.js";
import { taskActions, useNow, useTaskStore } from "./useTaskStore.js";
import { timerWords } from "./timerWords.js";

function Ring({ part }) {
  return (
    <svg className="ob-timer-ring" width="18" height="18" viewBox="0 0 20 20" fill="none" strokeWidth="2.6" aria-hidden="true">
      <circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="8" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - part * 100} transform="rotate(-90 10 10)" />
    </svg>
  );
}

/** Asks once whether the message may also show while another window is in front. Gone once it is answered. */
function OutsideNotice() {
  const [answer, setAnswer] = useState(() => globalThis.Notification?.permission);
  if (answer !== "default") return null;
  return <button type="button" className="ob-timer-ask" onClick={() => Notification.requestPermission().then(setAnswer, () => setAnswer("denied"))}>Tell me in other windows too</button>;
}

/** Puts the timer in its small window, or takes it back. */
function FloatButton() {
  const floating = Boolean(useFloatWindow()), label = floating ? "Close the small window" : "Keep on top of other windows";
  return <button type="button" className="ob-timer-float" aria-label={label} title={label} aria-pressed={floating} onClick={floating ? closeFloat : openFloat}><BarIcon name="float" /></button>;
}
function FloatChoice() {
  return <SwitchRow label="Float when I press Start" on={useFloatsOnStart()} onChange={setFloatsOnStart} />;
}

/** The timer in the top bar. Its panel opens by itself when the time is up. */
export default function TimerPill({ onOpenTask }) {
  const timer = useTaskStore((state) => state.timer);
  const task = useTaskStore((state) => state.tasks.find((item) => item.id === state.timer.taskId) || null);
  const event = useTaskStore((state) => state.lastEvent);
  const now = useNow(timer.running, 500);
  const words = timerWords(timer, now);
  if (!words) return null;
  const { phase } = timer, focus = phase === "focus", ended = phase === "over" || phase === "back";
  const { count } = workToday(timer, now), rounds = timer.today.count % ROUNDS || (timer.today.count && !focus ? ROUNDS : 0);
  const go = () => (phase === "over" ? taskActions.startBreak() : taskActions.toggleTimer(timer.taskId));
  const leave = (close) => { close(); taskActions.stopTimer(); };
  return (
    <BarPopover name="timer" label={`Timer: ${words.clock}${task ? `, ${task.title}` : ""}`} className={`is-${phase}${ended ? " is-ended" : ""}`} panelClassName="ob-timer-panel" panelLabel="Timer"
      openOn={ended ? event : null} button={<><Ring part={ended ? 1 : timerProgress(timer, now)} /><b>{words.clock}</b>{!ended && <span>{focus ? task?.title : "Break"}</span>}</>}>
      {(close) => <>
        {canFloat() && <FloatButton />}
        {phase === "over" ? <h3>Well done, {minutesInWords(timer.pomodoroMinutes)}</h3> : phase === "break" ? <h3>Break</h3> : phase === "back" ? <h3>The break is over</h3> : null}
        {task && <button type="button" className={focus ? "ob-timer-task" : "ob-timer-task is-next"} title="Open this task in Todo" onClick={() => { close(); onOpenTask?.(task.id); }}>{task.title}</button>}
        {!ended && <div className="ob-timer-clock" role="timer">{words.clock}{!timer.running && <small>{words.state}</small>}</div>}
        {timer.mode === "Pomodoro" && <div className="ob-timer-rounds" title="A long break comes after four">{Array.from({ length: ROUNDS }, (_, index) => <i key={index} className={index < rounds ? "is-full" : ""} />)}<span>{count} today</span></div>}
        <div className="ob-timer-actions">
          {(phase === "over" || task) && <button type="button" className="ob-gold" onClick={() => { if (!focus) close(); go(); }}>{words.next}</button>}
          {phase === "over" && task && <button type="button" className="ob-plain" onClick={() => { close(); taskActions.startTimer(task.id); }}>Skip break</button>}
          {task && (focus || phase === "over") && <button type="button" className="ob-plain" onClick={() => { if (focus) close(); taskActions.completeActiveTask(); }}>Task done</button>}
          <button type="button" className="ob-plain" onClick={() => leave(close)}>Stop</button>
        </div>
        {focus && <div className="ob-timer-foot"><TimerLength timer={timer} />{canFloat() && <FloatChoice />}<OutsideNotice /></div>}
      </>}
    </BarPopover>
  );
}

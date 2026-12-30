import React from "react";
import { Lock, Pause, Play } from "./icons.jsx";
import { formatBlockerNames, formatMinutes } from "./taskModel.js";
import { isTimed, timerProgress } from "./taskTimer.js";
import { taskActions, useBlockers, useNow, useTaskStore } from "./useTaskStore.js";

const SIZE = 24;
const STROKE = 2.2;
const RADIUS = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * RADIUS;

/**
 * 24px progress ring with a Play/Pause glyph plus the task's logged minutes.
 * Only the one running timer re-renders on the clock; every other ring is static.
 */
export default function TaskTimerRingButton({ task, showMinutes = true }) {
  const timer = useTaskStore((s) => s.timer);
  const active = timer.taskId === task.id;
  const running = isTimed(timer, task.id);
  const now = useNow(running);
  const progress = active && timer.phase === "focus" ? timerProgress(timer, now) : 0;
  const done = task.status === "DONE";
  const blockers = useBlockers(task.id);
  const blocked = blockers.length > 0 && !running;
  const hint = blocked ? `Blocked by: ${formatBlockerNames(blockers)}` : "";
  const label = running ? `Pause timer for ${task.title}` : blocked ? `Start focus timer for ${task.title} (${hint})` : `Start focus timer for ${task.title}`;
  return (
    <button
      type="button"
      className={`tm-ring-btn${running ? " is-running" : ""}${active && !running ? " is-paused" : ""}${blocked ? " is-blocked" : ""}`}
      onClick={(event) => { event.stopPropagation(); taskActions.toggleTimer(task.id); }}
      onPointerDown={(event) => event.stopPropagation()}
      disabled={done}
      aria-disabled={blocked || undefined}
      aria-label={label}
      title={done ? "Completed" : blocked ? hint : running ? "Pause timer" : "Start focus timer"}
    >
      <span className="tm-ring" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <circle className="tm-ring-track" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} />
          <circle className="tm-ring-fill" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} strokeLinecap="round"
            strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - progress)} transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`} />
        </svg>
        <span className="tm-ring-icon">{running ? <Pause size={10} strokeWidth={2.4} fill="currentColor" /> : blocked ? <Lock size={10} strokeWidth={2.4} /> : <Play size={10} strokeWidth={2.4} fill="currentColor" />}</span>
      </span>
      {showMinutes && task.focusMinutes > 0 && <span className="tm-ring-minutes">{formatMinutes(task.focusMinutes)}</span>}
    </button>
  );
}

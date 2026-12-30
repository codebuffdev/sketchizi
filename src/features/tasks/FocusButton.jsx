import React from "react";
import { Lock, Pause, Play } from "./icons.jsx";
import { formatBlockerNames } from "./taskModel.js";
import { isTimed } from "./taskTimer.js";
import { taskActions, useBlockers, useTaskStore } from "./useTaskStore.js";

/**
 * Starts or pauses the timer for a task, in every view. It shows when the task is pointed at, has the keys or is on the
 * timer. On a task that waits for another it stays clickable, so that the click can say what it waits for.
 */
export default function FocusButton({ task }) {
  const running = useTaskStore((state) => isTimed(state.timer, task.id));
  const blockers = useBlockers(task.id);
  if (task.status === "DONE") return null;
  const blocked = blockers.length > 0 && !running;
  const label = running ? `Pause timer for ${task.title}` : `Start focus timer for ${task.title}${blocked ? ` (Blocked by: ${formatBlockerNames(blockers)})` : ""}`;
  return (
    <button type="button" className={`tm-row-focus${running ? " is-running" : ""}`} aria-label={label} aria-disabled={blocked || undefined}
      title={blocked ? `Waits for: ${formatBlockerNames(blockers)}` : running ? "Pause" : "Focus on this task"}
      onClick={(event) => { event.stopPropagation(); taskActions.toggleTimer(task.id); }} onPointerDown={(event) => event.stopPropagation()}>
      {running ? <Pause size={13} fill="currentColor" /> : blocked ? <Lock size={13} /> : <Play size={13} fill="currentColor" />}<span>{running ? "Pause" : "Focus"}</span>
    </button>
  );
}

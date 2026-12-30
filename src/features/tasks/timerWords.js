import { formatClock } from "./taskModel.js";
import { breakMinutes, timerDisplayMs } from "./taskTimer.js";

/** What the timer says now, for the bar, its panel, the phone's dial and the browser tab. null when nothing is on it. */
export function timerWords(timer, now) {
  if (!timer.taskId && timer.phase === "focus") return null;
  const clock = formatClock(timerDisplayMs(timer, now));
  if (timer.phase === "over") return { clock: "Time is up", state: "Time is up", next: `Take ${breakMinutes(timer)} minutes` };
  if (timer.phase === "break") return { clock, state: "Break", next: "Back to work" };
  if (timer.phase === "back") return { clock: "Break is over", state: "Break is over", next: "Back to work" };
  return { clock, state: timer.running ? "Focus" : timer.elapsedMs > 0 ? "Paused" : "Ready", next: timer.running ? "Pause" : timer.elapsedMs > 0 ? "Continue" : "Start" };
}

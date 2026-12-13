import { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES, POMODORO_MINUTES, clampPomodoroMinutes, isBlocked, makeId } from "./taskModel.js";

/**
 * Timer state is timestamp based (`startedAt` + `elapsedMs`), so it survives
 * reloads, background-tab throttling and pop-out windows. There is exactly one
 * timer, so "single active timer" holds by construction: starting another task
 * replaces this one after committing its logged minutes.
 *
 * Every function takes and returns `{ tasks, timer }`.
 */

export const IDLE_TIMER = Object.freeze({
  taskId: null,
  mode: "Pomodoro",
  running: false,
  startedAt: null,
  elapsedMs: 0,
  pomodoroMinutes: POMODORO_MINUTES,
});

export function normalizeTimer(raw, tasks) {
  const pomodoroMinutes = clampPomodoroMinutes(raw?.pomodoroMinutes);
  if (!raw || typeof raw !== "object" || !tasks.some((t) => t.id === raw.taskId)) {
    return { ...IDLE_TIMER, pomodoroMinutes, mode: raw?.mode === "Stopwatch" ? "Stopwatch" : "Pomodoro" };
  }
  const running = Boolean(raw.running) && Number.isFinite(raw.startedAt);
  return {
    taskId: raw.taskId,
    mode: raw.mode === "Stopwatch" ? "Stopwatch" : "Pomodoro",
    running,
    startedAt: running ? raw.startedAt : null,
    elapsedMs: Math.max(0, Number.isFinite(raw.elapsedMs) ? raw.elapsedMs : 0),
    pomodoroMinutes,
  };
}

export const timerElapsed = (timer, now) => timer.elapsedMs + (timer.running && timer.startedAt != null ? Math.max(0, now - timer.startedAt) : 0);
/** Pomodoro length in ms, always derived from the stored minutes. */
export const timerTargetMs = (timer) => clampPomodoroMinutes(timer.pomodoroMinutes) * 60000;
export const timerRemaining = (timer, now) => Math.max(0, timerTargetMs(timer) - timerElapsed(timer, now));
/** Display value: countdown for Pomodoro, count-up for Stopwatch. */
export const timerDisplayMs = (timer, now) => (timer.mode === "Pomodoro" ? timerRemaining(timer, now) : timerElapsed(timer, now));
/** 0..1 ring fill. Stopwatch wraps every hour. */
export function timerProgress(timer, now) {
  const elapsed = timerElapsed(timer, now);
  if (timer.mode === "Pomodoro") return Math.min(1, elapsed / timerTargetMs(timer));
  return (elapsed % 3600000) / 3600000;
}

function logSession(task, minutes, mode, now, completedPomodoro = false) {
  return {
    ...task,
    focusMinutes: task.focusMinutes + minutes,
    pomodorosCompleted: task.pomodorosCompleted + (completedPomodoro ? 1 : 0),
    sessions: [...task.sessions, { id: makeId("s", now), date: new Date(now).toISOString(), duration: minutes, mode }],
  };
}

/** Writes the timer's un-logged time (>= 1 whole minute) to its task's history. */
function commit(state, now, { pomodoro = false } = {}) {
  const { timer } = state;
  if (!timer.taskId) return state;
  const minutes = pomodoro ? clampPomodoroMinutes(timer.pomodoroMinutes) : Math.floor(timerElapsed(timer, now) / 60000);
  if (minutes < 1) return state;
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === timer.taskId ? logSession(t, minutes, timer.mode, now, pomodoro) : t)),
  };
}

const cleared = (timer) => ({ ...IDLE_TIMER, mode: timer.mode, pomodoroMinutes: timer.pomodoroMinutes });
const paused = (timer, now) => (timer.running ? { ...timer, elapsedMs: timerElapsed(timer, now), running: false, startedAt: null } : timer);

export function startTimer(state, taskId, now) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "DONE") return state;
  if (isBlocked(taskId, state.tasks, state.edges || [])) return state;   // a blocked task can never be on the clock
  if (state.timer.taskId === taskId) {
    if (state.timer.running) return state;
    return { ...state, timer: { ...state.timer, running: true, startedAt: now } };
  }
  const settled = commit(state, now);
  return { ...settled, timer: { ...cleared(state.timer), taskId, running: true, startedAt: now } };
}

export function pauseTimer(state, now) {
  return state.timer.running ? { ...state, timer: paused(state.timer, now) } : state;
}

export function toggleTimer(state, taskId, now) {
  const { timer } = state;
  return timer.taskId === taskId && timer.running ? pauseTimer(state, now) : startTimer(state, taskId, now);
}

/** Reset discards the current un-logged interval and keeps the task assigned. */
export function resetTimer(state) {
  if (!state.timer.taskId) return state;
  return { ...state, timer: { ...state.timer, running: false, startedAt: null, elapsedMs: 0 } };
}

/** Switching mode settles the old interval first, then starts clean in the new mode. */
export function setTimerMode(state, mode, now) {
  const next = mode === "Stopwatch" ? "Stopwatch" : "Pomodoro";
  if (state.timer.mode === next) return state;
  const settled = commit(state, now);
  return { ...settled, timer: { ...settled.timer, mode: next, running: false, startedAt: null, elapsedMs: 0 } };
}

/** Called on an interval. Finishes a Pomodoro once its 25 minutes are up. */
export function tickTimer(state, now) {
  const { timer } = state;
  if (!timer.taskId || !timer.running || timer.mode !== "Pomodoro" || timerElapsed(timer, now) < timerTargetMs(timer)) return { state, completedPomodoro: false };
  const settled = commit(state, now, { pomodoro: true });
  return { state: { ...settled, timer: { ...settled.timer, running: false, startedAt: null, elapsedMs: 0 } }, completedPomodoro: true };
}

/** The dial's check button: log the time so far, mark the task DONE, free the timer. */
export function completeActiveTask(state, now) {
  const { timer } = state;
  if (!timer.taskId) return state;
  if (isBlocked(timer.taskId, state.tasks, state.edges || [])) return state;
  const settled = commit(state, now);
  return { ...settled, tasks: settled.tasks.map((t) => (t.id === timer.taskId ? { ...t, status: "DONE" } : t)), timer: cleared(timer) };
}

/**
 * Loads `taskId` into the (idle) timer so it is one tap from running: paused by default, running when
 * `autoStart`. Never loads a DONE or blocked task. Any other task's un-logged time is settled first.
 */
export function queueTimerFor(state, taskId, now, { autoStart = false } = {}) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "DONE" || isBlocked(taskId, state.tasks, state.edges || [])) return state;
  const settled = state.timer.taskId && state.timer.taskId !== taskId ? commit(state, now) : state;
  return { ...settled, timer: { ...cleared(state.timer), taskId, running: Boolean(autoStart), startedAt: autoStart ? now : null } };
}

/** A task finished or removed elsewhere: release the timer if it was on that task. */
export function releaseTimerFor(state, taskId, now, { log = true } = {}) {
  if (state.timer.taskId !== taskId) return state;
  const settled = log ? commit(state, now) : state;
  return { ...settled, timer: cleared(state.timer) };
}

/**
 * Sets the Pomodoro length (whole minutes, clamped 1-180). If the current task already has
 * Pomodoro time on the clock, that interval is settled (whole minutes logged) and the clock
 * restarts clean at the new length, mirroring a mode change.
 */
export function setPomodoroMinutes(state, minutes, now) {
  const next = clampPomodoroMinutes(minutes);
  if (next === state.timer.pomodoroMinutes) return state;
  const inProgress = state.timer.taskId && state.timer.mode === "Pomodoro" && timerElapsed(state.timer, now) > 0;
  const settled = inProgress ? commit(state, now) : state;
  const timer = inProgress
    ? { ...settled.timer, pomodoroMinutes: next, running: false, startedAt: null, elapsedMs: 0 }
    : { ...settled.timer, pomodoroMinutes: next };
  return { ...settled, timer };
}

export { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES };

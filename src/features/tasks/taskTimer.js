import { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES, POMODORO_MINUTES, clampPomodoroMinutes, isBlocked, localDateString, makeId } from "./taskModel.js";

/**
 * Timer state is timestamp based (`startedAt` + `elapsedMs`), so it survives
 * reloads, background-tab throttling and pop-out windows. There is exactly one
 * timer, so "single active timer" holds by construction: starting another task
 * replaces this one after committing its logged minutes.
 *
 * Every function takes and returns `{ tasks, timer }`.
 *
 * `phase` says what a Pomodoro is doing: "focus" (working, or paused), "over" (time is up, the break is
 * offered), "break" (the break runs), "back" (the break is over). A break needs no task: the task may be
 * ticked off when its time is up. `today` counts this device's work of one day.
 */

const PHASES = ["focus", "over", "break", "back"];
export const SHORT_BREAK = 5, LONG_BREAK = 15, ROUNDS = 4;
/** Time is up, or the break runs: the timer stays although its task may be gone. */
export const isResting = (timer) => timer.phase === "over" || timer.phase === "break";
/** Minutes of the break that comes now: the long one after every fourth Pomodoro. */
export const breakMinutes = (timer) => (timer.today.count > 0 && timer.today.count % ROUNDS === 0 ? LONG_BREAK : SHORT_BREAK);
const NO_WORK = Object.freeze({ date: "", count: 0, minutes: 0 });
/** The work of the day that holds `now`. */
export const workToday = (timer, now) => (timer.today.date === localDateString(now) ? timer.today : NO_WORK);

export const IDLE_TIMER = Object.freeze({
  taskId: null,
  mode: "Pomodoro",
  running: false,
  startedAt: null,
  elapsedMs: 0,
  pomodoroMinutes: POMODORO_MINUTES,
  phase: "focus",
  today: NO_WORK,
});

const whole = (value) => (Number.isInteger(value) && value > 0 ? value : 0);
const normalizeToday = (raw) => (typeof raw?.date === "string" && raw.date ? { date: raw.date, count: whole(raw.count), minutes: whole(raw.minutes) } : NO_WORK);

export function normalizeTimer(raw, tasks) {
  const pomodoroMinutes = clampPomodoroMinutes(raw?.pomodoroMinutes);
  const today = normalizeToday(raw?.today);
  const mode = raw?.mode === "Stopwatch" ? "Stopwatch" : "Pomodoro";
  const phase = mode === "Pomodoro" && PHASES.includes(raw?.phase) ? raw.phase : "focus";
  const known = Boolean(raw) && typeof raw === "object" && tasks.some((t) => t.id === raw.taskId);
  if (!known && !isResting({ phase })) return { ...IDLE_TIMER, pomodoroMinutes, mode, today };
  const running = Boolean(raw.running) && Number.isFinite(raw.startedAt);
  return {
    taskId: known ? raw.taskId : null,
    mode,
    running,
    startedAt: running ? raw.startedAt : null,
    elapsedMs: Math.max(0, Number.isFinite(raw.elapsedMs) ? raw.elapsedMs : 0),
    pomodoroMinutes,
    phase,
    today,
  };
}

export const timerElapsed = (timer, now) => timer.elapsedMs + (timer.running && timer.startedAt != null ? Math.max(0, now - timer.startedAt) : 0);
/** Length of the Pomodoro, or of its break, in ms. */
export const timerTargetMs = (timer) => (timer.phase === "break" ? breakMinutes(timer) : clampPomodoroMinutes(timer.pomodoroMinutes)) * 60000;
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
  if (!timer.taskId || timer.phase !== "focus") return state;
  const minutes = pomodoro ? clampPomodoroMinutes(timer.pomodoroMinutes) : Math.floor(timerElapsed(timer, now) / 60000);
  if (minutes < 1) return state;
  const sofar = workToday(timer, now);
  return {
    ...state,
    timer: { ...timer, today: { date: localDateString(now), count: sofar.count + (pomodoro ? 1 : 0), minutes: sofar.minutes + minutes } },
    tasks: state.tasks.map((t) => (t.id === timer.taskId ? logSession(t, minutes, timer.mode, now, pomodoro) : t)),
  };
}

const cleared = (timer) => ({ ...IDLE_TIMER, mode: timer.mode, pomodoroMinutes: timer.pomodoroMinutes, today: timer.today });
/** The timer without its task. A break goes on. */
const released = (timer) => (isResting(timer) ? { ...timer, taskId: null } : cleared(timer));
const paused = (timer, now) => (timer.running ? { ...timer, elapsedMs: timerElapsed(timer, now), running: false, startedAt: null } : timer);

export function startTimer(state, taskId, now) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "DONE") return state;
  if (isBlocked(taskId, state.tasks, state.edges || [])) return state;   // a blocked task can never be on the clock
  if (state.timer.taskId === taskId) {
    if (state.timer.phase !== "focus") return { ...state, timer: { ...cleared(state.timer), taskId, running: true, startedAt: now } };
    if (state.timer.running) return state;
    return { ...state, timer: { ...state.timer, running: true, startedAt: now } };
  }
  const settled = commit(state, now);
  return { ...settled, timer: { ...cleared(settled.timer), taskId, running: true, startedAt: now } };
}

export function pauseTimer(state, now) {
  return state.timer.running ? { ...state, timer: paused(state.timer, now) } : state;
}

/** Whether the clock runs on this task's work now (and not on its break). */
export const isTimed = (timer, taskId) => timer.running && timer.phase === "focus" && timer.taskId === taskId;

/** Leaves the timer: the minutes so far are kept, and nothing is on it any more. */
export function stopTimer(state, now) {
  const settled = commit(state, now);
  return { ...settled, timer: cleared(settled.timer) };
}

export function startBreak(state, now) {
  return state.timer.phase === "over" ? { ...state, timer: { ...state.timer, phase: "break", running: true, startedAt: now, elapsedMs: 0 } } : state;
}

export function toggleTimer(state, taskId, now) {
  const { timer } = state;
  return isTimed(timer, taskId) ? pauseTimer(state, now) : startTimer(state, taskId, now);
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
  return { ...settled, timer: { ...settled.timer, mode: next, phase: "focus", running: false, startedAt: null, elapsedMs: 0 } };
}

/**
 * Called on an interval. Ends a Pomodoro, or its break, once the time is up. `finished` says which one; `endedAt` is when
 * it was up, which can be long ago if the app was closed.
 */
export function tickTimer(state, now) {
  const { timer } = state;
  const onBreak = timer.phase === "break";
  if (!(timer.taskId || onBreak) || !timer.running || timer.mode !== "Pomodoro" || timerElapsed(timer, now) < timerTargetMs(timer)) return { state, finished: null, completedPomodoro: false };
  const endedAt = Math.min(now, timer.startedAt + timerTargetMs(timer) - timer.elapsedMs);
  const still = { running: false, startedAt: null, elapsedMs: 0 };
  if (onBreak) return { state: { ...state, timer: timer.taskId ? { ...timer, ...still, phase: "back" } : cleared(timer) }, finished: "break", endedAt, completedPomodoro: false };
  const settled = commit(state, endedAt, { pomodoro: true });
  return { state: { ...settled, timer: { ...settled.timer, ...still, phase: "over" } }, finished: "focus", endedAt, completedPomodoro: true };
}

/** The dial's check button: log the time so far, mark the task DONE, free the timer. */
export function completeActiveTask(state, now) {
  const { timer } = state;
  if (!timer.taskId) return state;
  if (isBlocked(timer.taskId, state.tasks, state.edges || [])) return state;
  const settled = commit(state, now);
  return { ...settled, tasks: settled.tasks.map((t) => (t.id === timer.taskId ? { ...t, status: "DONE" } : t)), timer: released(settled.timer) };
}

/**
 * Loads `taskId` into the (idle) timer so it is one tap from running: paused by default, running when
 * `autoStart`. Never loads a DONE or blocked task. Any other task's un-logged time is settled first.
 */
export function queueTimerFor(state, taskId, now, { autoStart = false } = {}) {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.status === "DONE" || isBlocked(taskId, state.tasks, state.edges || [])) return state;
  if (isResting(state.timer)) return { ...state, timer: { ...state.timer, taskId } };   // it is next, after the break
  const settled = state.timer.taskId && state.timer.taskId !== taskId ? commit(state, now) : state;
  return { ...settled, timer: { ...cleared(settled.timer), taskId, running: Boolean(autoStart), startedAt: autoStart ? now : null } };
}

/** A task finished or removed elsewhere: release the timer if it was on that task. */
export function releaseTimerFor(state, taskId, now, { log = true } = {}) {
  if (state.timer.taskId !== taskId) return state;
  const settled = log ? commit(state, now) : state;
  return { ...settled, timer: released(settled.timer) };
}

/**
 * Sets the Pomodoro length (whole minutes, clamped 1-180). If the current task already has
 * Pomodoro time on the clock, that interval is settled (whole minutes logged) and the clock
 * restarts clean at the new length, mirroring a mode change.
 */
export function setPomodoroMinutes(state, minutes, now) {
  const next = clampPomodoroMinutes(minutes);
  if (next === state.timer.pomodoroMinutes) return state;
  const inProgress = state.timer.taskId && state.timer.phase === "focus" && state.timer.mode === "Pomodoro" && timerElapsed(state.timer, now) > 0;
  const settled = inProgress ? commit(state, now) : state;
  const timer = inProgress
    ? { ...settled.timer, pomodoroMinutes: next, running: false, startedAt: null, elapsedMs: 0 }
    : { ...settled.timer, pomodoroMinutes: next };
  return { ...settled, timer };
}

/**
 * One choice for length and kind: a number of minutes, or "Stopwatch". What runs goes on: with the time so far when it
 * fits in the new length, else from the start (the minutes so far are kept).
 */
export function pickTimerLength(state, choice, now) {
  const { timer } = state;
  const wasRunning = timer.running && timer.phase === "focus";
  const minutes = choice === "Stopwatch" ? null : clampPomodoroMinutes(choice);
  if (minutes && timer.mode === "Pomodoro" && timerElapsed(timer, now) < minutes * 60000) return timer.pomodoroMinutes === minutes ? state : { ...state, timer: { ...timer, pomodoroMinutes: minutes } };
  let next = setTimerMode(state, minutes ? "Pomodoro" : "Stopwatch", now);
  if (minutes) next = setPomodoroMinutes(next, minutes, now);
  return wasRunning && next.timer.taskId && !next.timer.running ? startTimer(next, next.timer.taskId, now) : next;
}

export { MAX_POMODORO_MINUTES, MIN_POMODORO_MINUTES };

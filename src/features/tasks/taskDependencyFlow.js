import { formatBlockerNames, getBlockerMap, getBlockers, orderUnlocked, shortTitle } from "./taskModel.js";
import { isResting, queueTimerFor, releaseTimerFor } from "./taskTimer.js";

/**
 * Runs after every mutation (`prev` -> `next`) and restores the dependency invariants. Pure: no clock
 * (callers pass `now`), no storage, no React, so each rule is unit-testable.
 *
 *  1. A blocked task is never on the timer. If the mutation made the timer's task blocked (a new wire,
 *     or its upstream was re-opened), the timer is released and the minutes so far are logged.
 *  2. Tasks that were blocked and no longer are ("unlocked") are reported so the UI can say so.
 *  3. If the task that held the timer was just completed and that unlocked a downstream task, the
 *     downstream task is loaded into the timer: running when `autoStartNext`, otherwise paused with a
 *     one-click "Start" action.
 *
 * Returns `{ state, notice, unlocked }`. `notice` is `{ kind, message, action? }` or null; `unlocked`
 * lists the ids that just became startable.
 */
export function reconcileTaskState(prev, next, now, { autoStartNext = false } = {}) {
  let state = next;
  let notice = null;

  // 1. Blocked task on the clock -> stop it.
  const timedId = state.timer.taskId;
  if (timedId) {
    const blockers = getBlockers(timedId, state.tasks, state.edges);
    if (blockers.length) {
      const title = state.tasks.find((t) => t.id === timedId)?.title || "task";
      state = releaseTimerFor(state, timedId, now);
      notice = { kind: "stopped", message: `Paused ${shortTitle(title)}: it now waits for ${formatBlockerNames(blockers)}` };
    }
  }

  // 2. Which tasks just became startable?
  const before = getBlockerMap(prev.tasks, prev.edges);
  const after = getBlockerMap(state.tasks, state.edges);
  const alive = new Map(state.tasks.map((t) => [t.id, t]));
  const unlockedTasks = orderUnlocked(
    [...before.keys()].filter((id) => !after.has(id) && alive.get(id) && alive.get(id).status !== "DONE").map((id) => alive.get(id)),
  );
  const unlocked = unlockedTasks.map((t) => t.id);
  if (!unlockedTasks.length || notice) return { state, notice, unlocked };

  // 3. The timed task was completed -> hand the timer to the task it unlocked.
  const prevTimedId = prev.timer.taskId;
  const prevTimed = prevTimedId ? prev.tasks.find((t) => t.id === prevTimedId) : null;
  const completedTimed = prevTimed && prevTimed.status !== "DONE" && alive.get(prevTimedId)?.status === "DONE" ? alive.get(prevTimedId) : null;
  const feeders = completedTimed ? unlockedTasks.filter((t) => state.edges.some((e) => e.from === completedTimed.id && e.to === t.id)) : [];
  if (feeders.length && !state.timer.taskId) {
    const nextTask = feeders[0];
    const starts = autoStartNext && !isResting(state.timer);   // never in a break
    state = queueTimerFor(state, nextTask.id, now, { autoStart: starts });
    if (state.timer.taskId === nextTask.id) {
      const name = shortTitle(nextTask.title);
      notice = starts
        ? { kind: "advanced", message: `${shortTitle(completedTimed.title)} done, started ${name}` }
        : { kind: "advanced", message: `${shortTitle(completedTimed.title)} done, ${name} is next`, action: { label: "Start", taskId: nextTask.id } };
      return { state, notice, unlocked };
    }
  }

  const first = unlockedTasks[0];
  const name = shortTitle(first.title);
  notice = {
    kind: "unlocked",
    message: unlockedTasks.length === 1 ? `${name} can start now` : `${name} and ${unlockedTasks.length - 1} more can start now`,
    action: state.timer.running ? null : { label: "Start", taskId: first.id }, // a running timer is not taken away
  };
  return { state, notice, unlocked };
}

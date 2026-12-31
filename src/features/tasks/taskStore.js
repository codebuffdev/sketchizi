import {
  addEdgeTo, canConnect, cleanTag, createTask, defaultGraphPos, getBlockerMap, getBlockers, getOpenBlockers, blockedReason, normalizeEdges, normalizeTasks, normalizeTitle, settleDueDate, settleTask,
  formatDue, removeTaskAndEdges, tasksFromLegacyTodos,
} from "./taskModel.js";
import {
  completeActiveTask, isTimed, normalizeTimer, pauseTimer, pickTimerLength, releaseTimerFor, resetTimer, setPomodoroMinutes, setTimerMode, startBreak, startTimer, stopTimer, tickTimer,
} from "./taskTimer.js";
import { keepPast, normalizePast } from "./focusLog.js";
import { reconcileTaskState } from "./taskDependencyFlow.js";

/**
 * Local-first store with a Zustand-shaped surface (`getState`, `setState`,
 * `subscribe`) and `persist`-style localStorage hydration. This store knows no
 * backend (taskCloud.js keeps the list in the account); everything lives under one versioned key. Dependency-free so it runs in Node
 * tests and in the browser alike.
 */

export const TASK_STORAGE_KEY = "sketchizi.taskManager.v1";
const VERSION = 1;
const TASK_VIEWS = ["list", "board", "graph"];
const hasDayWords = (raw) => /"dueDate":\s*"(Today|Tomorrow)"/.test(raw || "");

/**
 * Shared blocker lookup for every surface (List, Board, Graph, drawer, dial). Memoised on the identity of
 * `tasks` and `edges`, which the store replaces immutably, so selectors get a stable reference between
 * unrelated updates (e.g. timer ticks) and `useSyncExternalStore` never loops.
 */
let blockerCache = { tasks: null, edges: null, map: null };
export function selectBlockerMap(state) {
  if (blockerCache.tasks !== state.tasks || blockerCache.edges !== state.edges) {
    blockerCache = { tasks: state.tasks, edges: state.edges, map: getBlockerMap(state.tasks, state.edges) };
  }
  return blockerCache.map;
}

export function hydrate(raw, now = Date.now()) {
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
  const data = parsed && typeof parsed === "object" ? parsed : {};
  const tasks = normalizeTasks(data.tasks).map((task) => settleTask(task, now));
  const edges = normalizeEdges(data.edges, tasks);
  let loaded = { tasks, edges, timer: normalizeTimer(data.timer, tasks) };
  // Data saved by an older build may have a blocked task on the clock; never resume it.
  if (loaded.timer.taskId && getBlockers(loaded.timer.taskId, tasks, edges).length) loaded = releaseTimerFor(loaded, loaded.timer.taskId, now);
  return {
    ...loaded,
    past: normalizePast(data.past),
    prefs: {
      view: TASK_VIEWS.includes(data.prefs?.view) ? data.prefs.view : "list",
      autoStartNext: Boolean(data.prefs?.autoStartNext),
    },
    // owner: the account this list belongs to. Kept with the list itself, so the two can never come apart.
    meta: { legacyImported: Boolean(data.meta?.legacyImported), owner: typeof data.meta?.owner === "string" ? data.meta.owner : null },
  };
}

export function createTaskStore({ storage = null, now = () => Date.now(), random = Math.random } = {}) {
  let state = { ...hydrate(storage?.getItem?.(TASK_STORAGE_KEY), now()), lastEvent: null, notice: null };
  const listeners = new Set();
  let noticeSeq = 0;
  let kept = true;   // whether storage holds what is in memory

  const persist = () => {
    try {
      const { tasks, edges, timer, prefs, meta, past } = state;
      storage?.setItem?.(TASK_STORAGE_KEY, JSON.stringify({ version: VERSION, tasks, edges, timer, prefs, meta, past }));
      kept = true;
      return true;
    } catch { kept = false; return false; /* quota or private mode: stay usable in memory */ }
  };
  // "Today" is only right on the day it is read, so the date it became is kept at once.
  if (hasDayWords(storage?.getItem?.(TASK_STORAGE_KEY))) persist();
  /**
   * Notes the time on every task that changed, so the newest change wins when two devices are merged.
   * A task that was only copied is not a change: its time must not beat a real edit made elsewhere.
   */
  const stamped = (next) => {
    if (next.tasks === state.tasks) return next;
    const before = new Map(state.tasks.map((t) => [t.id, t]));
    const at = now();
    return { ...next, past: keepPast(next.past, state.tasks, next.tasks, state.meta.owner), tasks: next.tasks.map((t) => {
      const old = before.get(t.id);
      return old && (old === t || JSON.stringify(old) === JSON.stringify(t)) ? old : { ...t, updatedAt: at };
    }) };
  };
  const commit = (next) => {
    if (next === state) return;
    state = stamped(next);
    persist();
    listeners.forEach((l) => l());
  };
  const update = (fn) => commit(fn(state));
  const patchTask = (id, fn) => update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) }));

  /** Transient toast shared by every view and the floating dial. Never persisted. */
  const notify = (message, action = null) => commit({ ...state, notice: { id: ++noticeSeq, message, action } });
  /** A mutation that can change who is blocked: reconciles the timer/unlocks and raises the right toast. */
  const mutate = (fn, { lead = null, undo = null } = {}) => {
    const prev = state;
    const raw = fn(prev);
    if (raw === prev) return { unlocked: [], notice: null };
    const result = reconcileTaskState(prev, raw, now(), { autoStartNext: raw.prefs.autoStartNext });
    let message = result.notice?.message ?? lead;
    if (lead && result.notice?.kind === "unlocked") message = `${lead}. ${result.notice.message}`;
    if (undo) message = lead;
    const next = message ? { ...result.state, notice: { id: ++noticeSeq, message, action: undo || result.notice?.action || null } } : result.state;
    commit(next);
    return result;
  };
  /** Refuses an action on a blocked task, naming the upstream task(s) in a toast. */
  const reject = (blockers, verb) => {
    const reason = blockedReason(blockers, verb);
    notify(reason);
    return { ok: false, reason, blockers };
  };

  const actions = {
    addTask(input = {}) {
      const task = settleTask(createTask({ ...input, graphPos: input.graphPos || defaultGraphPos(state.tasks.length) }, now(), random), now());
      update((s) => ({ ...s, tasks: [...s.tasks, task] }));
      return task;
    },
    /** Newest-first insert used by canvas sync. Returns the created tasks. */
    prependTasks(inputs) {
      const created = inputs.map((input, i) => settleTask(createTask({ ...input, graphPos: input.graphPos || defaultGraphPos(i) }, now() + i, random), now()));
      if (!created.length) return created;
      update((s) => {
        const rest = s.tasks.map((t, i) => ({ ...t, graphPos: t.graphPos || defaultGraphPos(created.length + i) }));
        return { ...s, tasks: [...created, ...rest] };
      });
      return created;
    },
    updateTask(id, changes) { patchTask(id, (t) => ({ ...t, ...changes })); },
    renameTask(id, title) {
      const next = normalizeTitle(title);
      if (next) patchTask(id, (t) => ({ ...t, title: next }));
    },
    deleteTask(id) {
      mutate((s) => {
        const released = releaseTimerFor(s, id, now(), { log: false });
        const { tasks, edges } = removeTaskAndEdges(released.tasks, released.edges, id);
        const alive = new Set(tasks.map((t) => t.id));
        return { ...released, tasks, edges: edges.filter((e) => alive.has(e.from) && alive.has(e.to)) };
      }, { lead: "Task deleted" });
    },
    /**
     * Starting (In Progress) or completing a task is refused while an upstream task is unfinished. Re-opening
     * to To Do is always allowed. Returns `{ ok, reason?, blockers?, unlocked? }`.
     */
    setStatus(id, status) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return { ok: false, reason: "Task not found." };
      if (task.status === status) return { ok: true, unlocked: [] };
      if (status !== "TODO") {
        const blockers = getOpenBlockers(id, state.tasks, state.edges);
        if (blockers.length) return reject(blockers, status === "DONE" ? "complete" : "start");
      }
      const result = mutate((s) => {
        const changed = { ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, status } : t)) };
        return status === "DONE" ? releaseTimerFor(changed, id, now()) : changed;
      });
      return { ok: true, unlocked: result.unlocked };
    },
    toggleDone(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return { ok: false, reason: "Task not found." };
      return actions.setStatus(id, task.status === "DONE" ? "TODO" : "DONE");
    },
    setTag(id, tag) { patchTask(id, (t) => ({ ...t, tag: cleanTag(tag) })); },
    setPriority(id, priority) { if ([0, 1, 2, 3].includes(priority)) patchTask(id, (t) => ({ ...t, priority })); },
    setDueDate(id, dueDate) { patchTask(id, (t) => ({ ...t, dueDate: settleDueDate(String(dueDate || "").slice(0, 20), now()) })); },
    /** Several tasks to one day, with one Undo that puts each back on its own day. */
    moveToDate(ids, dueDate) {
      const before = Object.fromEntries(state.tasks.filter((t) => ids.includes(t.id)).map((t) => [t.id, t.dueDate]));
      const count = Object.keys(before).length;
      if (!count) return;
      update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id in before ? { ...t, dueDate } : t)) }));
      notify(`${count} ${count === 1 ? "task" : "tasks"} moved to ${formatDue(dueDate, now()).replace(/^To/, "to")}`, { label: "Undo", dates: before });
    },
    restoreDates(dates) { update((s) => ({ ...s, tasks: s.tasks.map((t) => (Object.hasOwn(dates, t.id) ? { ...t, dueDate: dates[t.id] } : t)) })); },
    setNotes(id, notes) { patchTask(id, (t) => ({ ...t, notes: String(notes ?? "").slice(0, 20000) })); },
    setTimeSlot(id, timeSlot) { patchTask(id, (t) => ({ ...t, timeSlot: timeSlot || null })); },
    addSubtask(id, title) {
      const clean = normalizeTitle(title);
      if (!clean) return;
      patchTask(id, (t) => ({ ...t, subtasks: [...t.subtasks, { id: `st-${now().toString(36)}-${random().toString(36).slice(2, 7)}`, title: clean, done: false }] }));
    },
    toggleSubtask(id, subId) {
      patchTask(id, (t) => ({ ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) }));
    },
    deleteSubtask(id, subId) { patchTask(id, (t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) })); },
    clearCompleted() {
      update((s) => {
        const ids = new Set(s.tasks.filter((t) => t.status === "DONE").map((t) => t.id));
        return { ...s, tasks: s.tasks.filter((t) => !ids.has(t.id)), edges: s.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to)) };
      });
    },

    /**
     * Adds `from -> to` (`to` waits on `from`). Self-links, duplicates and cycles are refused with a toast.
     * If `to` was on the clock and is now blocked, its timer is stopped. Returns `{ok, reason}`.
     */
    connect(from, to) {
      const check = canConnect(state.tasks, state.edges, from, to);
      if (!check.ok) { notify(check.reason); return check; }
      mutate((s) => ({ ...s, edges: addEdgeTo(s.edges, from, to) }), { lead: "Link added" });
      return check;
    },
    /** Blocked state is derived, so dropping the wire unlocks the downstream task immediately. */
    removeEdge(edgeId) {
      const edge = state.edges.find((e) => e.id === edgeId);
      if (!edge) return { ok: false, unlocked: [] };
      const result = mutate((s) => ({ ...s, edges: s.edges.filter((e) => e.id !== edgeId) }), { lead: "Link removed", undo: { label: "Undo", edge } });
      return { ok: true, unlocked: result.unlocked };
    },
    /** The Undo of removeEdge. Nothing happens if a task is gone or the link would now close a circle. */
    restoreEdge(edge) {
      if (canConnect(state.tasks, state.edges, edge.from, edge.to).ok) mutate((s) => ({ ...s, edges: [...s.edges, edge] }));
    },

    /** Refused while the task is blocked; the toast names the upstream task. */
    startTimer(id) {
      const blockers = getBlockers(id, state.tasks, state.edges);
      if (blockers.length) return reject(blockers, "start");
      update((s) => startTimer(s, id, now()));
      return { ok: true };
    },
    pauseTimer() { update((s) => pauseTimer(s, now())); },
    toggleTimer(id) {
      if (isTimed(state.timer, id)) { update((s) => pauseTimer(s, now())); return { ok: true }; }
      return actions.startTimer(id);
    },
    resetTimer() { update((s) => resetTimer(s)); },
    setPomodoroMinutes(minutes) { update((s) => setPomodoroMinutes(s, minutes, now())); },
    pickTimerLength(choice) { update((s) => pickTimerLength(s, choice, now())); },
    stopTimer() { update((s) => stopTimer(s, now())); },
    startBreak() { update((s) => startBreak(s, now())); },
    setTimerMode(mode) { update((s) => setTimerMode(s, mode, now())); },
    /** The dial's check button. Completing the active task may hand the timer to the task it unlocks. */
    completeActiveTask() {
      const id = state.timer.taskId;
      if (!id) return { ok: false };
      const blockers = getBlockers(id, state.tasks, state.edges);
      if (blockers.length) return reject(blockers, "complete");
      const result = mutate((s) => completeActiveTask(s, now()));
      return { ok: true, unlocked: result.unlocked };
    },
    notify,
    dismissNotice(id) { if (state.notice && (id == null || state.notice.id === id)) commit({ ...state, notice: null }); },
    setAutoStartNext(value) {
      const next = Boolean(value);
      if (state.prefs.autoStartNext !== next) update((s) => ({ ...s, prefs: { ...s.prefs, autoStartNext: next } }));
    },
    tick() {
      const result = tickTimer(state, now());
      if (!result.finished) return;
      // Another browser tab may have ended it a moment ago: then its list counts, or the work would be logged twice.
      if (kept && storage) {
        let there = null;
        try { there = JSON.parse(storage.getItem(TASK_STORAGE_KEY))?.timer; } catch { /* nothing to read */ }
        if (there && there.startedAt !== state.timer.startedAt) { actions.rehydrate(); return; }
      }
      const task = state.tasks.find((t) => t.id === state.timer.taskId);
      commit({ ...result.state, lastEvent: { type: result.finished === "focus" ? "pomodoro-complete" : "break-complete", taskId: state.timer.taskId, title: task?.title || "", at: result.endedAt } });
    },

    setView(view) { if (TASK_VIEWS.includes(view) && view !== state.prefs.view) update((s) => ({ ...s, prefs: { ...s.prefs, view } })); },

    /** One-time import of the old per-canvas Todo list so nothing is lost. */
    importLegacyTodos(items) {
      if (state.meta.legacyImported) return 0;
      const imported = state.tasks.length === 0 ? tasksFromLegacyTodos(items, now(), random) : [];
      update((s) => ({ ...s, tasks: [...s.tasks, ...imported], meta: { ...s.meta, legacyImported: true } }));
      return imported.length;
    },

    /** Puts another list in place: a merge with what is saved elsewhere, or another person's own list. */
    applyList({ tasks, edges }, owner = state.meta.owner) {
      const { timer, prefs, meta } = state;
      let { past } = state;
      if (owner === meta.owner) past = keepPast(past, state.tasks, tasks, owner);   // deleted on another device
      else if (!meta.owner) past = past.map((item) => (item.owner ? item : { ...item, owner }));   // the list joins the account that signed in
      state = { ...state, ...hydrate(JSON.stringify({ tasks, edges, timer, prefs, past, meta: { ...meta, owner } }), now()) };
      const kept = persist();
      listeners.forEach((l) => l());
      return kept;
    },

    /** Re-read storage (another browser tab wrote to it). */
    rehydrate() {
      const raw = storage?.getItem?.(TASK_STORAGE_KEY);
      state = { ...hydrate(raw, now()), lastEvent: state.lastEvent, notice: state.notice };
      if (hasDayWords(raw)) persist();   // written by a tab or device that still has the older version
      listeners.forEach((l) => l());
    },
  };

  return {
    getState: () => state,
    setState: (partial) => commit({ ...state, ...(typeof partial === "function" ? partial(state) : partial) }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    actions,
  };
}

function browserStorage() {
  try {
    const s = globalThis.localStorage;
    const probe = "__sketchizi_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch { return null; }
}

export const taskStore = createTaskStore({ storage: browserStorage() });

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === TASK_STORAGE_KEY) taskStore.actions.rehydrate();
  });
}

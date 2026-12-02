import {
  addEdgeTo, canConnect, createTask, defaultGraphPos, normalizeEdges, normalizeTasks, normalizeTitle,
  removeTaskAndEdges, tasksFromLegacyTodos,
} from "./taskModel.js";
import {
  IDLE_TIMER, completeActiveTask, normalizeTimer, pauseTimer, releaseTimerFor, resetTimer, setPomodoroMinutes, setTimerMode, startTimer, tickTimer, toggleTimer,
} from "./taskTimer.js";

/**
 * Local-first store with a Zustand-shaped surface (`getState`, `setState`,
 * `subscribe`) and `persist`-style localStorage hydration. There is no backend;
 * everything lives under one versioned key. Dependency-free so it runs in Node
 * tests and in the browser alike.
 */

export const TASK_STORAGE_KEY = "sketchizi.taskManager.v1";
const VERSION = 1;

export function hydrate(raw) {
  let parsed = null;
  try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
  const data = parsed && typeof parsed === "object" ? parsed : {};
  const tasks = normalizeTasks(data.tasks);
  return {
    tasks,
    edges: normalizeEdges(data.edges, tasks),
    timer: normalizeTimer(data.timer, tasks),
    prefs: { view: ["list", "board", "graph"].includes(data.prefs?.view) ? data.prefs.view : "list" },
    meta: { legacyImported: Boolean(data.meta?.legacyImported) },
  };
}

export function createTaskStore({ storage = null, now = () => Date.now(), random = Math.random } = {}) {
  let state = { ...hydrate(storage?.getItem?.(TASK_STORAGE_KEY)), lastEvent: null };
  const listeners = new Set();

  const persist = () => {
    try {
      const { tasks, edges, timer, prefs, meta } = state;
      storage?.setItem?.(TASK_STORAGE_KEY, JSON.stringify({ version: VERSION, tasks, edges, timer, prefs, meta }));
    } catch { /* quota or private mode: stay usable in memory */ }
  };
  const commit = (next) => {
    if (next === state) return;
    state = next;
    persist();
    listeners.forEach((l) => l());
  };
  const update = (fn) => commit(fn(state));
  const patchTask = (id, fn) => update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? fn(t) : t)) }));

  const actions = {
    addTask(input = {}) {
      const task = createTask({ ...input, graphPos: input.graphPos || defaultGraphPos(state.tasks.length) }, now(), random);
      update((s) => ({ ...s, tasks: [...s.tasks, task] }));
      return task;
    },
    /** Newest-first insert used by canvas sync. Returns the created tasks. */
    prependTasks(inputs) {
      const created = inputs.map((input, i) => createTask({ ...input, graphPos: input.graphPos || defaultGraphPos(i) }, now() + i, random));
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
      update((s) => {
        const released = releaseTimerFor(s, id, now(), { log: false });
        const { tasks, edges } = removeTaskAndEdges(released.tasks, released.edges, id);
        const alive = new Set(tasks.map((t) => t.id));
        return { ...released, tasks, edges: edges.filter((e) => alive.has(e.from) && alive.has(e.to)) };
      });
    },
    setStatus(id, status) {
      update((s) => {
        const task = s.tasks.find((t) => t.id === id);
        if (!task || task.status === status) return s;
        const changed = { ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, status } : t)) };
        return status === "DONE" ? releaseTimerFor(changed, id, now()) : changed;
      });
    },
    toggleDone(id) {
      const task = state.tasks.find((t) => t.id === id);
      if (task) actions.setStatus(id, task.status === "DONE" ? "TODO" : "DONE");
    },
    setPriority(id, priority) { if ([0, 1, 2, 3].includes(priority)) patchTask(id, (t) => ({ ...t, priority })); },
    setDueDate(id, dueDate) { patchTask(id, (t) => ({ ...t, dueDate: String(dueDate || "").slice(0, 20) })); },
    setNotes(id, notes) { patchTask(id, (t) => ({ ...t, notes: String(notes ?? "").slice(0, 20000) })); },
    setTimeSlot(id, timeSlot) { patchTask(id, (t) => ({ ...t, timeSlot: timeSlot || null })); },
    moveGraph(id, pos) {
      if (!Number.isFinite(pos?.x) || !Number.isFinite(pos?.y)) return;
      patchTask(id, (t) => ({ ...t, graphPos: { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) } }));
    },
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

    /** Returns `{ok, reason}` so the UI can explain a rejected connection. */
    connect(from, to) {
      const check = canConnect(state.tasks, state.edges, from, to);
      if (check.ok) update((s) => ({ ...s, edges: addEdgeTo(s.edges, from, to) }));
      return check;
    },
    removeEdge(edgeId) { update((s) => ({ ...s, edges: s.edges.filter((e) => e.id !== edgeId) })); },

    startTimer(id) { update((s) => startTimer(s, id, now())); },
    pauseTimer() { update((s) => pauseTimer(s, now())); },
    toggleTimer(id) { update((s) => toggleTimer(s, id, now())); },
    resetTimer() { update((s) => resetTimer(s)); },
    setPomodoroMinutes(minutes) { update((s) => setPomodoroMinutes(s, minutes, now())); },
    setTimerMode(mode) { update((s) => setTimerMode(s, mode, now())); },
    completeActiveTask() { update((s) => completeActiveTask(s, now())); },
    tick() {
      const result = tickTimer(state, now());
      if (result.completedPomodoro) commit({ ...result.state, lastEvent: { type: "pomodoro-complete", taskId: state.timer.taskId, at: now() } });
    },

    setView(view) { if (["list", "board", "graph"].includes(view) && view !== state.prefs.view) update((s) => ({ ...s, prefs: { ...s.prefs, view } })); },

    /** One-time import of the old per-canvas Todo list so nothing is lost. */
    importLegacyTodos(items) {
      if (state.meta.legacyImported) return 0;
      const imported = state.tasks.length === 0 ? tasksFromLegacyTodos(items, now(), random) : [];
      update((s) => ({ ...s, tasks: [...s.tasks, ...imported], meta: { ...s.meta, legacyImported: true } }));
      return imported.length;
    },

    /** Re-read storage (another browser tab wrote to it). */
    rehydrate() {
      const next = hydrate(storage?.getItem?.(TASK_STORAGE_KEY));
      state = { ...next, lastEvent: state.lastEvent };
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

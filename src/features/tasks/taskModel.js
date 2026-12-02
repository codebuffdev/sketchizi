/**
 * Pure domain model for the Sketchizi Task Manager. No React, no storage, no
 * clock access (callers pass `now`) so every rule here is unit-testable.
 */

export const STATUSES = ["TODO", "IN_PROGRESS", "DONE"];
export const STATUS_LABELS = { TODO: "To Do", IN_PROGRESS: "In Progress", DONE: "Completed" };
export const PRIORITIES = [
  { value: 0, label: "P0", name: "Urgent" },
  { value: 1, label: "P1", name: "High" },
  { value: 2, label: "P2", name: "Normal" },
  { value: 3, label: "P3", name: "Low" },
];
/** Eight one-hour blocks: 09:00-10:00 ... 16:00-17:00. */
export const TIME_SLOTS = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"];
export const POMODORO_MINUTES = 25;
export const MIN_POMODORO_MINUTES = 1;
export const MAX_POMODORO_MINUTES = 180;
export const POMODORO_PRESETS = [15, 25, 45, 60];

/** Whole minutes within 1-180; anything unusable falls back to the 25 minute default. */
export function clampPomodoroMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return POMODORO_MINUTES;
  return Math.min(MAX_POMODORO_MINUTES, Math.max(MIN_POMODORO_MINUTES, n));
}
export const MAX_TITLE_LENGTH = 500;
export const MAX_NOTES_LENGTH = 20000;
export const SESSION_MODES = ["Pomodoro", "Stopwatch", "Focus"];

export const SMART_VIEWS = [
  { id: "all", label: "All Tasks" },
  { id: "today", label: "Today" },
  { id: "priority", label: "Priority P0–P1" },
  { id: "blocked-time", label: "Time-Blocked" },
];

export const GRAPH_CARD_WIDTH = 188;
export const GRAPH_CARD_HEIGHT = 64;

const clampPriority = (value) => (Number.isInteger(value) && value >= 0 && value <= 3 ? value : 2);
const str = (value, max = MAX_TITLE_LENGTH) => String(value ?? "").slice(0, max);
const finiteOr = (value, fallback) => (Number.isFinite(value) ? value : fallback);

export function normalizeTitle(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
}

export function localDateString(now = Date.now()) {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function defaultGraphPos(index) {
  const column = index % 4;
  const row = Math.floor(index / 4);
  return { x: 24 + column * (GRAPH_CARD_WIDTH + 28), y: 24 + row * (GRAPH_CARD_HEIGHT + 36) };
}

let idCounter = 0;
export function makeId(prefix, now = Date.now(), random = Math.random) {
  idCounter = (idCounter + 1) % 1e6;
  return `${prefix}-${now.toString(36)}-${random().toString(36).slice(2, 7)}${idCounter.toString(36)}`;
}

export function createTask(input = {}, now = Date.now(), random = Math.random) {
  return {
    id: input.id || makeId("t", now, random),
    title: normalizeTitle(input.title) || "Untitled task",
    status: STATUSES.includes(input.status) ? input.status : "TODO",
    priority: clampPriority(input.priority),
    tag: str(input.tag, 40).replace(/^#/, ""),
    dueDate: str(input.dueDate, 20),
    timeSlot: TIME_SLOTS.includes(input.timeSlot) || input.timeSlot === "17:00" ? input.timeSlot : null,
    linkedCanvas: normalizeLinkedCanvas(input.linkedCanvas),
    focusMinutes: Math.max(0, Math.floor(finiteOr(input.focusMinutes, 0))),
    pomodorosCompleted: Math.max(0, Math.floor(finiteOr(input.pomodorosCompleted, 0))),
    notes: str(input.notes, MAX_NOTES_LENGTH),
    subtasks: Array.isArray(input.subtasks) ? input.subtasks.map((s, i) => normalizeSubtask(s, i, now, random)).filter(Boolean) : [],
    sessions: Array.isArray(input.sessions) ? input.sessions.map(normalizeSession).filter(Boolean) : [],
    graphPos: normalizePos(input.graphPos, defaultGraphPos(0)),
  };
}

function normalizeLinkedCanvas(link) {
  if (!link || typeof link !== "object") return null;
  const node = str(link.node, 200);
  if (!node) return null;
  return { tab: str(link.tab, 200), node, type: str(link.type, 80) || "node" };
}
function normalizeSubtask(sub, index, now, random) {
  const title = normalizeTitle(sub?.title);
  if (!title) return null;
  return { id: sub.id || makeId("st", now + index, random), title, done: Boolean(sub.done) };
}
function normalizeSession(session) {
  if (!session || typeof session !== "object") return null;
  const duration = Math.max(0, finiteOr(session.duration, 0));
  return {
    id: str(session.id, 80) || makeId("s"),
    date: str(session.date, 40),
    duration,
    mode: SESSION_MODES.includes(session.mode) ? session.mode : "Focus",
  };
}
function normalizePos(pos, fallback) {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return fallback;
  return { x: Math.max(0, pos.x), y: Math.max(0, pos.y) };
}

/** Defensive read of persisted data: drops malformed rows instead of crashing. */
export function normalizeTasks(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  raw.forEach((item, index) => {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || seen.has(item.id)) return;
    seen.add(item.id);
    const task = createTask(item);
    if (!item.graphPos) task.graphPos = defaultGraphPos(index);
    out.push(task);
  });
  return out;
}

export function normalizeEdges(raw, tasks) {
  if (!Array.isArray(raw)) return [];
  const ids = new Set(tasks.map((t) => t.id));
  const seen = new Set();
  return raw.filter((e) => {
    if (!e || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to) return false;
    const key = `${e.from}>${e.to}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((e) => ({ id: str(e.id, 80) || makeId("e"), from: e.from, to: e.to }));
}

// ---------------------------------------------------------------- quick add

/**
 * Pulls `p0`-`p3`, `#tag` and `today`/`tomorrow` out of free text. Each kind is
 * consumed at most once (first occurrence); everything else stays in the title.
 * If nothing is left for a title, the original text is kept as the title.
 */
export function parseQuickAdd(input, defaultPriority = 2) {
  const original = normalizeTitle(input);
  let priority = clampPriority(defaultPriority);
  let tag = "";
  let dueDate = "";
  let hasPriority = false;
  const kept = [];
  for (const token of original.split(" ").filter(Boolean)) {
    const pri = /^p([0-3])$/i.exec(token);
    const tg = /^#([\p{L}\p{N}_-]{1,40})$/u.exec(token);
    const due = /^(today|tomorrow)$/i.exec(token);
    if (pri && !hasPriority) { priority = Number(pri[1]); hasPriority = true; continue; }
    if (tg && !tag) { tag = tg[1]; continue; }
    if (due && !dueDate) { dueDate = due[1].toLowerCase() === "today" ? "Today" : "Tomorrow"; continue; }
    kept.push(token);
  }
  const title = kept.join(" ");
  if (!title) return { title: original, priority: clampPriority(defaultPriority), tag: "", dueDate: "" };
  return { title, priority, tag, dueDate };
}

// -------------------------------------------------------------- dependencies

/** True if adding from -> to would close a loop (a path to -> ... -> from exists). */
export function wouldCreateCycle(edges, from, to) {
  if (from === to) return true;
  const next = new Map();
  for (const e of edges) {
    if (!next.has(e.from)) next.set(e.from, []);
    next.get(e.from).push(e.to);
  }
  const stack = [to];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (id === from) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const n of next.get(id) || []) stack.push(n);
  }
  return false;
}

export function canConnect(tasks, edges, from, to) {
  if (!from || !to) return { ok: false, reason: "Pick two tasks to connect." };
  if (from === to) return { ok: false, reason: "A task can't depend on itself." };
  if (!tasks.some((t) => t.id === from) || !tasks.some((t) => t.id === to)) return { ok: false, reason: "Task not found." };
  if (edges.some((e) => e.from === from && e.to === to)) return { ok: false, reason: "Already connected." };
  if (wouldCreateCycle(edges, from, to)) return { ok: false, reason: "That would create a circular dependency." };
  return { ok: true, reason: "" };
}

export function addEdgeTo(edges, from, to, id) {
  return [...edges, { id: id || makeId("e"), from, to }];
}

/** Upstream tasks that still gate `taskId` (not DONE). Done tasks are never blocked. */
export function getBlockers(taskId, tasks, edges) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task || task.status === "DONE") return [];
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return edges.filter((e) => e.to === taskId).map((e) => byId.get(e.from)).filter((t) => t && t.status !== "DONE");
}
export const isBlocked = (taskId, tasks, edges) => getBlockers(taskId, tasks, edges).length > 0;

export function blockedIdSet(tasks, edges) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const set = new Set();
  for (const e of edges) {
    const up = byId.get(e.from);
    const down = byId.get(e.to);
    if (up && down && up.status !== "DONE" && down.status !== "DONE") set.add(down.id);
  }
  return set;
}

export function removeTaskAndEdges(tasks, edges, id) {
  return { tasks: tasks.filter((t) => t.id !== id), edges: edges.filter((e) => e.from !== id && e.to !== id) };
}

export function bezierPath(x1, y1, x2, y2) {
  const dx = Math.max(48, Math.abs(x2 - x1) / 2);
  return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
}

// ------------------------------------------------------------------- views

export function isDueToday(task, now = Date.now()) {
  return task.dueDate === "Today" || task.dueDate === localDateString(now);
}

export function matchesSmartView(task, view, now = Date.now()) {
  switch (view) {
    case "today": return isDueToday(task, now);
    case "priority": return task.priority <= 1;
    case "blocked-time": return Boolean(task.timeSlot);
    default: return true;
  }
}
export const filterTasks = (tasks, view, now) => tasks.filter((t) => matchesSmartView(t, view, now));

export function summarize(tasks) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "DONE").length;
  return { total, done, left: total - done, progress: total ? Math.round((done / total) * 100) : 0 };
}

export function formatDue(dueDate) {
  if (!dueDate) return "";
  if (dueDate === "Today" || dueDate === "Tomorrow") return dueDate;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!m) return dueDate;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
export function formatMinutes(minutes) {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 60) return `${m}m`;
  return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`;
}

// ------------------------------------------------------------------ search

/** Subsequence fuzzy score; -1 means no match. Rewards prefixes, word starts and runs. */
export function fuzzyScore(query, text) {
  const q = String(query || "").toLowerCase().replace(/\s+/g, "");
  const t = String(text || "").toLowerCase();
  if (!q) return 0;
  let score = 0;
  let ti = 0;
  let run = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const found = t.indexOf(q[qi], ti);
    if (found < 0) return -1;
    const wordStart = found === 0 || /[\s\-_/#]/.test(t[found - 1]);
    run = found === ti && qi > 0 ? run + 1 : 0;
    score += 1 + (wordStart ? 4 : 0) + run * 2 - Math.min(found - ti, 6) * 0.25;
    ti = found + 1;
  }
  if (t.startsWith(q)) score += 8;
  return score - t.length * 0.01;
}

export function searchTasks(tasks, query, limit = 8) {
  const q = String(query || "").trim();
  if (!q) return tasks.slice(0, limit);
  return tasks
    .map((task) => ({ task, score: Math.max(fuzzyScore(q, task.title), fuzzyScore(q, `${task.title} ${task.tag}`) - 1) }))
    .filter((r) => r.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.task);
}

// ----------------------------------------------------------------- legacy

/** Converts the old per-canvas Todo items ({text, completed, section}) into tasks. */
export function tasksFromLegacyTodos(items, now = Date.now(), random = Math.random) {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => item && normalizeTitle(item.text))
    .map((item, index) => {
      const done = Boolean(item.completed) || item.section === "completed";
      return createTask({
        id: typeof item.id === "string" ? `legacy-${item.id}` : undefined,
        title: item.text,
        status: done ? "DONE" : "TODO",
        graphPos: defaultGraphPos(index),
      }, now + index, random);
    });
}

/**
 * Pure domain model for the Sketchizi Task Manager. No React, no storage, no
 * clock access (callers pass `now`) so every rule here is unit-testable.
 */

export const STATUSES = ["TODO", "IN_PROGRESS", "DONE"];
export const STATUS_LABELS = { TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done" };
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
export const GRAPH_CARD_HEIGHT = 76;

const clampPriority = (value) => (Number.isInteger(value) && value >= 0 && value <= 3 ? value : 2);
/** Without NUL characters: pasted text can hold them, and the database cannot. */
const str = (value, max = MAX_TITLE_LENGTH) => String(value ?? "").replaceAll("\0", "").slice(0, max);
const finiteOr = (value, fallback) => (Number.isFinite(value) ? value : fallback);

export function normalizeTitle(value) {
  return String(value ?? "").replaceAll("\0", "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
}

export function localDateString(now = Date.now()) {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The date itself, or "" for anything that is not a `YYYY-MM-DD` day. */
export const isoDate = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || "") ? value : "");

/** `YYYY-MM-DD` moved by whole calendar days, whatever the clocks do in between. */
export function shiftDate(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  return localDateString(new Date(year, month - 1, day + days).getTime());
}

/**
 * "Today" and "Tomorrow" as the day they mean now. The words used to be saved as they are, so a task
 * for today was still for today a week later.
 */
export function settleDueDate(dueDate, now = Date.now()) {
  if (dueDate === "Today") return localDateString(now);
  if (dueDate === "Tomorrow") return shiftDate(localDateString(now), 1);
  return dueDate;
}
export const settleTask = (task, now) => (task.dueDate === "Today" || task.dueDate === "Tomorrow" ? { ...task, dueDate: settleDueDate(task.dueDate, now) } : task);

/** Any time of day, `HH:MM`. */
const isClockTime = (value) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Where a card stood when they were placed by hand. Still saved, for versions of the app that read it. */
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
    timeSlot: isClockTime(input.timeSlot) ? input.timeSlot : null,
    linkedCanvas: normalizeLinkedCanvas(input.linkedCanvas),
    focusMinutes: Math.max(0, Math.floor(finiteOr(input.focusMinutes, 0))),
    pomodorosCompleted: Math.max(0, Math.floor(finiteOr(input.pomodorosCompleted, 0))),
    notes: str(input.notes, MAX_NOTES_LENGTH),
    subtasks: Array.isArray(input.subtasks) ? input.subtasks.map((s, i) => normalizeSubtask(s, i, now, random)).filter(Boolean) : [],
    sessions: Array.isArray(input.sessions) ? input.sessions.map(normalizeSession).filter(Boolean) : [],
    graphPos: normalizePos(input.graphPos, defaultGraphPos(0)),
    ...(Number.isFinite(input.updatedAt) ? { updatedAt: input.updatedAt } : {}),   // when it was last changed, on any device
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

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
/** The next day with that name, `YYYY-MM-DD`. On a Friday, "friday" is a week from now: that day has the word "today". */
function nextWeekday(name, now) {
  const ahead = (WEEKDAYS.indexOf(name) - new Date(now).getDay() + 7) % 7;
  return shiftDate(localDateString(now), ahead || 7);
}

/**
 * Pulls `p0`-`p3`, `#tag`, `today`/`tomorrow` and a time it starts with ("14:00 Call Leo") out of
 * free text. A weekday and a time also count at the end ("Call Leo friday 14:00", "Swim on saturday at 9:00"), and
 * only there: "Plan the friday party" is a title. Each kind is consumed at most once (first occurrence); everything
 * else stays in the title.
 * `days: false` leaves the days alone, for places that already know the day.
 * If nothing is left for a title, the original text is kept as the title.
 */
export function parseQuickAdd(input, defaultPriority = 2, { days = true, now = Date.now() } = {}) {
  const original = normalizeTitle(input);
  let priority = clampPriority(defaultPriority);
  let tag = "";
  let dueDate = "";
  let hasPriority = false;
  const kept = [];
  const tokens = original.split(" ").filter(Boolean);
  const asTime = (token) => { const time = /^\d:/.test(token || "") ? `0${token}` : token; return isClockTime(time) ? time : ""; };
  let timeSlot = asTime(tokens[0]);
  for (const token of timeSlot ? tokens.slice(1) : tokens) {
    const pri = /^p([0-3])$/i.exec(token);
    const tg = /^#([\p{L}\p{N}_-]{1,40})$/u.exec(token);
    const due = days && /^(today|tomorrow)$/i.exec(token);
    if (pri && !hasPriority) { priority = Number(pri[1]); hasPriority = true; continue; }
    if (tg && !tag) { tag = tg[1]; continue; }
    if (due && !dueDate) { dueDate = due[1].toLowerCase() === "today" ? "Today" : "Tomorrow"; continue; }
    kept.push(token);
  }
  for (let last = kept.at(-1); last; last = kept.at(-1)) {
    const time = !timeSlot && asTime(last), day = days && !dueDate && WEEKDAYS.includes(last.toLowerCase());
    if (!time && !day) break;
    if (time) timeSlot = time; else dueDate = nextWeekday(last.toLowerCase(), now);
    kept.pop();
    if (kept.length > 1 && kept.at(-1).toLowerCase() === (time ? "at" : "on")) kept.pop();
  }
  const title = kept.join(" ");
  if (!title) return { title: original, priority: clampPriority(defaultPriority), tag: "", dueDate: "" };
  return { title, priority, tag, dueDate, ...(timeSlot ? { timeSlot } : {}) };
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

/**
 * Tasks that may be linked as a new blocker of `taskId` (`candidate -> taskId`): never the task itself, never one
 * already linked, never one that would close a loop (A -> B -> A). Reuses `canConnect`, so the Inspector menu and
 * the store's own guard can never disagree.
 */
export function eligibleBlockers(tasks, edges, taskId) {
  return tasks.filter((t) => canConnect(tasks, edges, t.id, taskId).ok);
}

/** `YYYY-MM-DD` for the same weekday one week out. */
export function nextWeekDate(now = Date.now()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 7);
  return localDateString(d.getTime());
}

export function addEdgeTo(edges, from, to, id) {
  return [...edges, { id: id || makeId("e"), from, to }];
}

export const NO_BLOCKERS = Object.freeze([]);

/**
 * THE single definition of "blocked". Every surface (List, Board, Graph, drawer, floating dial, store
 * guards) derives from this map so they can never disagree.
 *
 * A task is blocked when at least one incoming edge comes from a task that is not DONE. Tasks that are
 * already DONE are never shown as blocked. Returns Map<taskId, frozen Task[]>; absent key = not blocked.
 */
export function getBlockerMap(tasks, edges) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const lists = new Map();
  for (const e of edges) {
    const up = byId.get(e.from);
    const down = byId.get(e.to);
    if (!up || !down || up.status === "DONE" || down.status === "DONE") continue;
    const list = lists.get(down.id);
    if (!list) lists.set(down.id, [up]);
    else if (!list.includes(up)) list.push(up);
  }
  for (const [id, list] of lists) lists.set(id, Object.freeze(list));
  return lists;
}

/** Upstream tasks that still gate `taskId` (not DONE). Done tasks are never blocked. */
export const getBlockers = (taskId, tasks, edges) => getBlockerMap(tasks, edges).get(taskId) || NO_BLOCKERS;
export const isBlocked = (taskId, tasks, edges) => getBlockers(taskId, tasks, edges).length > 0;
export const blockedIdSet = (tasks, edges) => new Set(getBlockerMap(tasks, edges).keys());

/**
 * Blockers a task would have if it were open. Used to guard re-opening a DONE task straight into
 * In Progress: a DONE task reports no blockers, but its upstream may still be unfinished.
 */
export function getOpenBlockers(taskId, tasks, edges) {
  const asOpen = tasks.map((t) => (t.id === taskId && t.status === "DONE" ? { ...t, status: "TODO" } : t));
  return getBlockers(taskId, asOpen, edges);
}

const shortTitle = (title, max = 40) => (title.length > max ? `${title.slice(0, max - 1)}…` : title);
export const formatBlockerNames = (blockers) => blockers.map((t) => shortTitle(t.title)).join(", ");

/** Toast/tooltip text for a rejected action on a blocked task. */
export function blockedReason(blockers, verb = "start") {
  const names = formatBlockerNames(blockers);
  return verb === "complete" ? `Can't complete yet — blocked by: ${names}` : `Blocked by: ${names}`;
}
export { shortTitle };

/** Unlocked downstream tasks ordered by urgency (P0 first), then by their existing order. */
export function orderUnlocked(tasks) {
  return tasks.map((t, i) => ({ t, i })).sort((a, b) => a.t.priority - b.t.priority || a.i - b.i).map((x) => x.t);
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

// --------------------------------------------------------------------- tags

/** One word without "#": "#Side project" is "Side-project". */
export const cleanTag = (text) => str(text, 200).trim().replace(/^#+\s*/, "").replace(/\s+/g, "-").slice(0, 40);
/** "Work" and "work" are one group. */
export const tagKey = (tag) => String(tag || "").toLowerCase();
export const TAG_COLORS = 8;

/**
 * The tags in use, in the order they were first given: `[{ key, tag, color, open }]`. `color` is a number below
 * TAG_COLORS that follows from the name, or the next free one when an earlier tag has it. `open` counts unfinished tasks.
 */
export function tagsOf(tasks) {
  const tags = new Map(), taken = new Set();
  for (const { tag, status } of tasks) {
    if (!tag) continue;
    const key = tagKey(tag);
    let entry = tags.get(key);
    if (!entry) {
      let color = [...key].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 9973, 7) % TAG_COLORS;
      if (taken.size < TAG_COLORS) while (taken.has(color)) color = (color + 1) % TAG_COLORS;
      taken.add(color);
      tags.set(key, entry = { key, tag, color, open: 0 });
    }
    if (status !== "DONE") entry.open += 1;
  }
  return [...tags.values()];
}

export function summarize(tasks) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === "DONE").length;
  return { total, done, left: total - done, progress: total ? Math.round((done / total) * 100) : 0 };
}

export function formatDue(dueDate, now = Date.now()) {
  if (!dueDate) return "";
  for (const word of ["Today", "Tomorrow"]) if (dueDate === word || dueDate === settleDueDate(word, now)) return word;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate);
  if (!m) return dueDate;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** The same, but a day of the coming week goes by its name: "Sat". */
export function formatDay(dueDate, now = Date.now()) {
  const today = localDateString(now);
  if (!isoDate(dueDate) || dueDate <= shiftDate(today, 1) || dueDate > shiftDate(today, 6)) return formatDue(dueDate, now);
  const [year, month, day] = dueDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { weekday: "short" });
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

/**
 * A length as it is typed, in minutes: "90", "2h", "1.5h", "1h 30m", "1h30", "1:30", "45 min". Null when it is no length.
 */
export function parseMinutes(text) {
  const typed = String(text ?? "").trim().toLowerCase().replace(",", ".");
  const clock = /^(\d+):([0-5]?\d)$/.exec(typed);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) || null;
  const parts = /^(?:(\d*\.?\d+)\s*h(?:ours?|rs?)?)?\s*(?:(\d+)\s*(?:m(?:in(?:ute)?s?)?)?)?$/.exec(typed);
  return (parts && Math.round(Number(parts[1] || 0) * 60 + Number(parts[2] || 0))) || null;
}

/** "25 minutes", "2 hours", "1 hour 30 minutes". */
export function minutesInWords(minutes) {
  const hours = Math.floor(minutes / 60), rest = minutes % 60, some = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;
  return [hours && some(hours, "hour"), (rest || !hours) && some(rest, "minute")].filter(Boolean).join(" ");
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

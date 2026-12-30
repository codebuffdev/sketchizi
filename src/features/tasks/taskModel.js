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

export function defaultGraphPos(index) {
  const column = index % 4;
  const row = Math.floor(index / 4);
  return { x: 24 + column * (GRAPH_CARD_WIDTH + 28), y: 24 + row * (GRAPH_CARD_HEIGHT + 36) };
}

// ---- Open-spot placement for the full-bleed graph canvas --------------------------------------
export const GRAPH_NEW_CARD = { w: 224, h: 96 };       // footprint reserved for a new card
export const GRAPH_SCAN_STEP = { x: 256, y: 124 };
export const GRAPH_CARD_MARGIN = 24;
/** Floating UI, in screen px: top HUD, left smart rail, right controls, bottom pill/hint/Map. */
export const GRAPH_SAFE_ZONE = { top: 290, left: 96, right: 260, bottom: 100 };

const boxesOverlap = (a, b, margin) =>
  a.x < b.x + b.w + margin && a.x + a.w + margin > b.x && a.y < b.y + b.h + margin && a.y + a.h + margin > b.y;

/**
 * Picks a graphPos for a new task that is inside the visible, un-covered part of the canvas and clear of
 * every existing card. Safe zones are applied in screen space, then converted to world coordinates with
 * world = (screen - graphPan) / graphZoom. Scans a 256x124 grid outward from the centre of the safe area (then a finer 16px pass inside it).
 * Falls back to the nearest free spot off-screen (x, y >= 0) and finally to the row below all cards.
 * @param {Array<{graphPos:{x:number,y:number}}>} existingTasks cards currently visible on the graph
 * @param {{x:number,y:number}} graphPan
 * @param {number} graphZoom
 * @param {{width:number,height:number}} [viewport] defaults to window.innerWidth / innerHeight
 */
export function findOpenGraphPosition(existingTasks = [], graphPan = { x: 0, y: 0 }, graphZoom = 1, viewport = null) {
  const vw = viewport?.width ?? (typeof window !== "undefined" ? window.innerWidth : 1280);
  const vh = viewport?.height ?? (typeof window !== "undefined" ? window.innerHeight : 800);
  const zoom = Number.isFinite(graphZoom) && graphZoom > 0 ? graphZoom : 1;
  const pan = { x: finiteOr(graphPan?.x, 0), y: finiteOr(graphPan?.y, 0) };
  const toWorld = (sx, sy) => ({ x: (sx - pan.x) / zoom, y: (sy - pan.y) / zoom });

  const s0 = toWorld(GRAPH_SAFE_ZONE.left, GRAPH_SAFE_ZONE.top);
  const s1 = toWorld(vw - GRAPH_SAFE_ZONE.right, vh - GRAPH_SAFE_ZONE.bottom);
  const { w, h } = GRAPH_NEW_CARD;
  const boxes = (existingTasks || []).filter((t) => t?.graphPos).map((t) => ({ x: t.graphPos.x, y: t.graphPos.y, w: GRAPH_CARD_WIDTH, h: GRAPH_CARD_HEIGHT }));
  const isFree = (x, y) => { const c = { x, y, w, h }; return !boxes.some((b) => boxesOverlap(c, b, GRAPH_CARD_MARGIN)); };

  const cx = Math.round((s0.x + s1.x) / 2 - w / 2);
  const cy = Math.round((s0.y + s1.y) / 2 - h / 2);
  const candidates = (radius) => {
    const list = [];
    for (let i = -radius; i <= radius; i += 1) for (let j = -radius; j <= radius; j += 1) {
      list.push({ x: cx + i * GRAPH_SCAN_STEP.x, y: cy + j * GRAPH_SCAN_STEP.y, d: Math.hypot(i * GRAPH_SCAN_STEP.x, j * GRAPH_SCAN_STEP.y), ring: Math.max(Math.abs(i), Math.abs(j)) });
    }
    return list.sort((a, b) => a.ring - b.ring || a.d - b.d);   // outward spiral order
  };
  const inSafeArea = (c) => c.x >= s0.x && c.y >= s0.y && c.x + w <= s1.x && c.y + h <= s1.y;

  // Pass 1: inside the visible safe area. Pass 2: anywhere on the canvas (x, y >= 0 is the store's floor).
  const all = candidates(40).filter((c) => c.x >= 0 && c.y >= 0);
  const visibleSpot = all.find((c) => inSafeArea(c) && isFree(c.x, c.y));
  if (visibleSpot) return { x: Math.round(visibleSpot.x), y: Math.round(visibleSpot.y) };
  // Pass 1b: the 256x124 grid can miss a small safe window (e.g. zoomed in), so refine to 16px inside it.
  const fine = [];
  const fx0 = Math.max(0, Math.ceil(s0.x)); const fy0 = Math.max(0, Math.ceil(s0.y));
  for (let x = fx0; x + w <= s1.x; x += 16) for (let y = fy0; y + h <= s1.y; y += 16) fine.push({ x, y, d: Math.hypot(x - cx, y - cy) });
  fine.sort((a, b) => a.d - b.d);
  const fineSpot = fine.find((c) => isFree(c.x, c.y));
  if (fineSpot) return { x: fineSpot.x, y: fineSpot.y };
  const anySpot = all.find((c) => isFree(c.x, c.y));
  if (anySpot) return { x: Math.round(anySpot.x), y: Math.round(anySpot.y) };
  const bottom = boxes.reduce((max, b) => Math.max(max, b.y + b.h), 0);
  return { x: 24, y: Math.round(bottom + GRAPH_CARD_MARGIN * 2) };
}

/** Places several new tasks one after another so they don't land on each other either. */
export function placeGraphTasks(inputs, existingTasks, graphPan, graphZoom, viewport = null) {
  const placed = [...existingTasks];
  return inputs.map((input) => {
    const graphPos = input.graphPos || findOpenGraphPosition(placed, graphPan, graphZoom, viewport);
    placed.push({ graphPos });
    return { ...input, graphPos };
  });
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

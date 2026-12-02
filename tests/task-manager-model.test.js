import test from "node:test";
import assert from "node:assert/strict";
import {
  bezierPath, canConnect, createTask, filterTasks, formatClock, formatMinutes, getBlockers, isBlocked, normalizeEdges, normalizeTasks,
  parseQuickAdd, searchTasks, summarize, tasksFromLegacyTodos, wouldCreateCycle,
} from "../src/features/tasks/taskModel.js";
import { IDLE_TIMER, timerDisplayMs, timerProgress } from "../src/features/tasks/taskTimer.js";
import { TASK_STORAGE_KEY, createTaskStore } from "../src/features/tasks/taskStore.js";
import { extractCanvasActionItems } from "../src/features/tasks/canvasActionItems.js";

const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), dump: () => m.get(TASK_STORAGE_KEY) }; };
const clock = (start = 1_700_000_000_000) => { let t = start; const fn = () => t; fn.advance = (ms) => { t += ms; }; return fn; };
const makeStore = (now = clock()) => ({ now, storage: memoryStorage() });
const build = (opts = makeStore()) => ({ ...opts, store: createTaskStore(opts) });
const MIN = 60000;

test("quick add: extracts priority, tag and due date and keeps the rest as the title", () => {
  assert.deepEqual(parseQuickAdd("Ship release p0 #infra today"), { title: "Ship release", priority: 0, tag: "infra", dueDate: "Today" });
  assert.deepEqual(parseQuickAdd("call mom TOMORROW P3"), { title: "call mom", priority: 3, tag: "", dueDate: "Tomorrow" });
  assert.equal(parseQuickAdd("plan today's agenda").title, "plan today's agenda");
  assert.equal(parseQuickAdd("write docs", 1).priority, 1, "cycle-button priority is the default");
  assert.equal(parseQuickAdd("write docs p2", 1).priority, 2, "inline token overrides it");
});
test("quick add: only the first of each token kind is consumed; token-only input stays a title", () => {
  const r = parseQuickAdd("fix p1 p3 #a #b");
  assert.deepEqual([r.title, r.priority, r.tag], ["fix p3 #b", 1, "a"]);
  assert.equal(parseQuickAdd("today").title, "today");
  assert.equal(parseQuickAdd("p0").priority, 2);
});

test("dependencies: rejects self-links, duplicates and cycles", () => {
  const tasks = ["a", "b", "c"].map((id) => createTask({ id, title: id }));
  const edges = [{ id: "1", from: "a", to: "b" }, { id: "2", from: "b", to: "c" }];
  assert.equal(canConnect(tasks, edges, "a", "a").ok, false);
  assert.equal(canConnect(tasks, edges, "a", "b").reason, "Already connected.");
  assert.equal(canConnect(tasks, edges, "c", "a").ok, false);
  assert.equal(wouldCreateCycle(edges, "c", "a"), true);
  assert.equal(canConnect(tasks, edges, "a", "c").ok, true);
});

test("blocked: derived from incoming edges whose source is not DONE", () => {
  const a = createTask({ id: "a", title: "a" });
  const b = createTask({ id: "b", title: "b" });
  const edges = [{ id: "1", from: "a", to: "b" }];
  assert.equal(isBlocked("b", [a, b], edges), true);
  assert.deepEqual(getBlockers("b", [a, b], edges).map((t) => t.id), ["a"]);
  assert.equal(isBlocked("b", [{ ...a, status: "DONE" }, b], edges), false);
  assert.equal(isBlocked("a", [a, b], edges), false, "upstream is never blocked by its dependents");
  assert.equal(isBlocked("b", [a, { ...b, status: "DONE" }], edges), false, "done tasks are not shown as blocked");
});

test("smart views", () => {
  const now = new Date(2026, 11, 1, 10).getTime();
  const tasks = [
    createTask({ id: "1", title: "t", dueDate: "Today", priority: 3 }),
    createTask({ id: "2", title: "p", priority: 1 }),
    createTask({ id: "3", title: "s", timeSlot: "10:00" }),
    createTask({ id: "4", title: "iso", dueDate: "2026-12-01" }),
  ];
  assert.deepEqual(filterTasks(tasks, "today", now).map((t) => t.id), ["1", "4"]);
  assert.deepEqual(filterTasks(tasks, "priority", now).map((t) => t.id), ["2"]);
  assert.deepEqual(filterTasks(tasks, "blocked-time", now).map((t) => t.id), ["3"]);
  assert.equal(filterTasks(tasks, "all", now).length, 4);
});

test("formatting, summary, bezier, fuzzy search", () => {
  assert.equal(formatClock(25 * MIN), "25:00");
  assert.equal(formatClock(61_999), "01:01");
  assert.equal(formatMinutes(40), "40m");
  assert.equal(formatMinutes(125), "2h 5m");
  assert.deepEqual(summarize([createTask({ title: "a", status: "DONE" }), createTask({ title: "b" })]), { total: 2, done: 1, left: 1, progress: 50 });
  assert.match(bezierPath(0, 0, 200, 100), /^M0,0 C\d+,0 \d+,100 200,100$/);
  const tasks = ["Neon DB cluster", "Write docs", "Deploy gateway"].map((title) => createTask({ title }));
  assert.equal(searchTasks(tasks, "ndb")[0].title, "Neon DB cluster");
  assert.equal(searchTasks(tasks, "zzz").length, 0);
});

test("normalize: malformed persisted data is repaired or dropped, never thrown", () => {
  const tasks = normalizeTasks([null, { id: 1 }, { id: "a", title: "ok", priority: 9, status: "NOPE", subtasks: [{ title: "" }, { title: "s" }] }, { id: "a", title: "dup" }]);
  assert.equal(tasks.length, 1);
  assert.deepEqual([tasks[0].priority, tasks[0].status, tasks[0].subtasks.length], [2, "TODO", 1]);
  assert.equal(normalizeEdges([{ from: "a", to: "zz" }, { from: "a", to: "a" }], tasks).length, 0);
});

test("legacy todo import: converts items once and never overwrites existing tasks", () => {
  const legacy = [{ id: "x", text: "Old open", completed: false, section: "active" }, { id: "y", text: "Old done", completed: false, section: "completed" }, { text: "  " }];
  assert.deepEqual(tasksFromLegacyTodos(legacy).map((t) => [t.title, t.status]), [["Old open", "TODO"], ["Old done", "DONE"]]);
  const { store } = build();
  assert.equal(store.actions.importLegacyTodos(legacy), 2);
  assert.equal(store.actions.importLegacyTodos(legacy), 0, "second call is a no-op");
  const other = build();
  other.store.actions.addTask({ title: "mine" });
  assert.equal(other.store.actions.importLegacyTodos(legacy), 0, "existing tasks are kept untouched");
  assert.equal(other.store.getState().tasks.length, 1);
});

test("store: persists to storage and rehydrates; deleting a task removes its edges", () => {
  const ctx = build();
  const a = ctx.store.actions.addTask({ title: "A" });
  const b = ctx.store.actions.addTask({ title: "B" });
  assert.equal(ctx.store.actions.connect(a.id, b.id).ok, true);
  assert.equal(ctx.store.actions.connect(b.id, a.id).ok, false);
  const reopened = createTaskStore({ storage: ctx.storage, now: ctx.now });
  assert.equal(reopened.getState().tasks.length, 2);
  assert.equal(reopened.getState().edges.length, 1);
  reopened.actions.deleteTask(a.id);
  assert.equal(reopened.getState().edges.length, 0);
});

test("timer: single active timer; switching logs >= 1m of the previous task and ignores shorter runs", () => {
  const ctx = build();
  const { store, now } = ctx;
  const a = store.actions.addTask({ title: "A" });
  const b = store.actions.addTask({ title: "B" });
  store.actions.setTimerMode("Stopwatch");
  store.actions.startTimer(a.id);
  now.advance(3 * MIN + 20_000);
  store.actions.startTimer(b.id);
  let s = store.getState();
  assert.equal(s.timer.taskId, b.id);
  assert.equal(s.timer.running, true);
  const ta = s.tasks.find((t) => t.id === a.id);
  assert.deepEqual([ta.focusMinutes, ta.sessions.length, ta.sessions[0].mode, ta.sessions[0].duration], [3, 1, "Stopwatch", 3]);
  now.advance(30_000);
  store.actions.startTimer(a.id);
  s = store.getState();
  assert.equal(s.tasks.find((t) => t.id === b.id).sessions.length, 0, "under a minute is not logged");
});

test("timer: pause keeps elapsed, resume continues, reset discards", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  store.actions.setTimerMode("Stopwatch");
  store.actions.toggleTimer(a.id);
  now.advance(90_000);
  store.actions.toggleTimer(a.id);
  assert.equal(store.getState().timer.running, false);
  assert.equal(store.getState().timer.elapsedMs, 90_000);
  now.advance(10 * MIN);
  assert.equal(timerDisplayMs(store.getState().timer, now()), 90_000, "paused time does not advance");
  store.actions.toggleTimer(a.id);
  now.advance(30_000);
  assert.equal(timerDisplayMs(store.getState().timer, now()), 120_000);
  store.actions.resetTimer();
  assert.deepEqual([store.getState().timer.elapsedMs, store.getState().timer.running, store.getState().timer.taskId], [0, false, a.id]);
  assert.equal(store.getState().tasks[0].focusMinutes, 0);
});

test("timer: pomodoro counts down, completes once at 25m, logs a session and a pomodoro", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  store.actions.startTimer(a.id);
  now.advance(10 * MIN);
  store.actions.tick();
  assert.equal(store.getState().timer.running, true);
  assert.equal(timerDisplayMs(store.getState().timer, now()), 15 * MIN);
  assert.ok(Math.abs(timerProgress(store.getState().timer, now()) - 0.4) < 1e-9);
  now.advance(15 * MIN + 5000);
  store.actions.tick();
  store.actions.tick();
  const t = store.getState().tasks[0];
  assert.deepEqual([t.focusMinutes, t.pomodorosCompleted, t.sessions.length, t.sessions[0].mode], [25, 1, 1, "Pomodoro"]);
  assert.equal(store.getState().timer.running, false);
  assert.equal(store.getState().lastEvent.type, "pomodoro-complete");
});

test("timer: completing via the dial logs time, marks DONE and frees the timer; checking a task off releases it too", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  const b = store.actions.addTask({ title: "B" });
  store.actions.setTimerMode("Stopwatch");
  store.actions.startTimer(a.id);
  now.advance(5 * MIN);
  store.actions.completeActiveTask();
  let s = store.getState();
  assert.deepEqual([s.tasks[0].status, s.tasks[0].focusMinutes, s.timer.taskId], ["DONE", 5, null]);
  store.actions.startTimer(b.id);
  now.advance(2 * MIN);
  store.actions.toggleDone(b.id);
  s = store.getState();
  assert.deepEqual([s.tasks[1].focusMinutes, s.timer.taskId], [2, null]);
  store.actions.startTimer(a.id);
  assert.equal(store.getState().timer.taskId, null, "a completed task cannot start a timer");
});

test("timer: deleting the timed task releases the timer without logging; running timer survives reload", () => {
  const ctx = build();
  const a = ctx.store.actions.addTask({ title: "A" });
  ctx.store.actions.startTimer(a.id);
  const reopened = createTaskStore({ storage: ctx.storage, now: ctx.now });
  assert.equal(reopened.getState().timer.running, true);
  ctx.now.advance(2 * MIN);
  assert.equal(timerDisplayMs(reopened.getState().timer, ctx.now()), 23 * MIN);
  reopened.actions.deleteTask(a.id);
  assert.deepEqual([reopened.getState().timer.taskId, reopened.getState().tasks.length], [null, 0]);
  assert.equal(IDLE_TIMER.running, false);
});

test("timer: changing mode settles the old interval first", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  store.actions.startTimer(a.id);
  now.advance(4 * MIN);
  store.actions.setTimerMode("Stopwatch");
  const s = store.getState();
  assert.deepEqual([s.timer.mode, s.timer.running, s.timer.elapsedMs, s.tasks[0].focusMinutes], ["Stopwatch", false, 0, 4]);
});

test("canvas sync: labelled nodes become ordered, deduplicated, linked action items", () => {
  const rect = (id, x, y, extra = {}) => ({ id, type: "rectangle", x, y, ...extra });
  const text = (id, containerId, t) => ({ id, type: "text", containerId, text: t });
  const elements = [
    rect("api", 300, 0), text("t1", "api", "Orders API"),
    rect("db", 0, 0), text("t2", "db", "Neon DB Cluster"),
    rect("gone", 0, 200, { isDeleted: true }), text("t3", "gone", "Deleted"),
    rect("blank", 0, 400),
    { id: "arr", type: "arrow", x: 0, y: 0 },
    rect("q", 0, 300), text("t4", "q", "Order Queue"),
  ];
  const items = extractCanvasActionItems(elements, { tabId: "tab-1" });
  assert.deepEqual(items.map((i) => i.title), ["Provision Neon DB Cluster", "Implement Orders API", "Configure Order Queue"]);
  assert.deepEqual(items[0].linkedCanvas, { tab: "tab-1", node: "Neon DB Cluster", type: "rectangle" });
  const again = extractCanvasActionItems(elements, { tabId: "tab-1", existing: [{ linkedCanvas: items[0].linkedCanvas }] });
  assert.equal(again.length, 2, "nodes already tracked are skipped");
  assert.deepEqual(extractCanvasActionItems(null), []);
});

test("store: prependTasks puts new items first", () => {
  const { store } = build();
  store.actions.addTask({ title: "existing" });
  store.actions.prependTasks([{ title: "n1" }, { title: "n2" }]);
  assert.deepEqual(store.getState().tasks.map((t) => t.title), ["n1", "n2", "existing"]);
});

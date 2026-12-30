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

test("pomodoro length: defaults to 25, clamps to 1-180, survives reload", async () => {
  const { clampPomodoroMinutes } = await import("../src/features/tasks/taskModel.js");
  assert.deepEqual([clampPomodoroMinutes(0), clampPomodoroMinutes(500), clampPomodoroMinutes("abc"), clampPomodoroMinutes(7.6), clampPomodoroMinutes(undefined)], [1, 180, 25, 8, 25]);
  const ctx = build();
  assert.equal(ctx.store.getState().timer.pomodoroMinutes, 25);
  ctx.store.actions.setPomodoroMinutes(50);
  assert.equal(createTaskStore({ storage: ctx.storage, now: ctx.now }).getState().timer.pomodoroMinutes, 50);
  ctx.store.actions.setPomodoroMinutes(9999);
  assert.equal(ctx.store.getState().timer.pomodoroMinutes, 180);
});

test("pomodoro length: drives countdown, ring progress, completion and logged minutes", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  store.actions.setPomodoroMinutes(45);
  store.actions.startTimer(a.id);
  assert.equal(timerDisplayMs(store.getState().timer, now()), 45 * MIN);
  now.advance(15 * MIN);
  assert.ok(Math.abs(timerProgress(store.getState().timer, now()) - 1 / 3) < 1e-9);
  store.actions.tick();
  assert.equal(store.getState().timer.running, true, "25 minutes in is not done for a 45 minute pomodoro");
  now.advance(30 * MIN);
  store.actions.tick();
  const t = store.getState().tasks[0];
  assert.deepEqual([t.focusMinutes, t.pomodorosCompleted, t.sessions[0].duration], [45, 1, 45]);
  assert.equal(store.getState().timer.pomodoroMinutes, 45, "length is kept after a pomodoro finishes");
});

test("pomodoro length: reset uses the new length; changing it mid-run settles and restarts", () => {
  const { store, now } = build();
  const a = store.actions.addTask({ title: "A" });
  store.actions.startTimer(a.id);
  now.advance(5 * MIN);
  store.actions.setPomodoroMinutes(15);
  let s = store.getState();
  assert.deepEqual([s.timer.running, s.timer.elapsedMs, s.tasks[0].focusMinutes], [false, 0, 5]);
  assert.equal(timerDisplayMs(s.timer, now()), 15 * MIN);
  store.actions.startTimer(a.id);
  now.advance(2 * MIN);
  store.actions.resetTimer();
  assert.equal(timerDisplayMs(store.getState().timer, now()), 15 * MIN);
});

test("delete: purges the task, every edge touching it, and never leaves orphan wires", () => {
  const { store } = build();
  const [a, b, c] = ["A", "B", "C"].map((title) => store.actions.addTask({ title }));
  store.actions.connect(a.id, b.id);
  store.actions.connect(b.id, c.id);
  store.actions.connect(a.id, c.id);
  store.actions.deleteTask(b.id);
  const s = store.getState();
  assert.deepEqual(s.tasks.map((t) => t.title), ["A", "C"]);
  assert.deepEqual(s.edges.map((e) => [e.from, e.to]), [[a.id, c.id]]);
  store.actions.deleteTask(a.id);
  assert.equal(store.getState().edges.length, 0);
});

test("clear completed removes done tasks and their wires", () => {
  const { store } = build();
  const [a, b] = ["A", "B"].map((title) => store.actions.addTask({ title }));
  store.actions.connect(a.id, b.id);
  store.actions.setStatus(a.id, "DONE");
  store.actions.clearCompleted();
  assert.deepEqual([store.getState().tasks.length, store.getState().edges.length], [1, 0]);
});

// ---- UI contract guards (source-level; the sandbox has no browser to render in)
import { readFileSync } from "node:fs";
const src = (name) => readFileSync(new URL(`../src/features/tasks/${name}`, import.meta.url), "utf8");

test("floating dial: no pop-out code remains; the details card holds Pause/Resume, Done, Minimize and Close", () => {
  const dial = src("FloatingTimerDial.jsx");
  assert.doesNotMatch(dial, /documentPictureInPicture|window\.open|ExternalLink|createPortal|\.css\?raw/);
  assert.doesNotMatch(dial, /tm-orbit|tm-dial-tooltip/, "the old hover pill and orbit buttons are replaced by the card");
  assert.match(dial, /className="tm-dialcard-btn is-complete"[\s\S]*taskActions\.completeActiveTask\(\)/);
  assert.match(dial, /className="tm-dialcard-btn is-icon"[\s\S]*setMinimized\(true\)/);
  assert.match(dial, /tm-dial-chip/);
  assert.doesNotMatch(src("tasks.css"), /tm-pop-/);
});

test("floating dial card has a Close button that pauses the timer and hides the dial until it runs again", () => {
  const dial = src("FloatingTimerDial.jsx");
  assert.match(dial, /className="tm-dialcard-close" onClick=\{closeTimer\}/);
  // "Closed" is persisted (shared across tabs/windows), keyed by the dismissed task id.
  assert.match(dial, /const closeTimer = \(\) => \{ if \(timer\.phase !== "focus"\) \{ taskActions\.stopTimer\(\); return; \} taskActions\.pauseTimer\(\); writeDismissed\(task\.id\); setDismissedId\(task\.id\); \};/);
  assert.match(dial, /const closed = Boolean\(task\) && dismissedId === task\.id && !timer\.running;/);
  assert.match(dial, /if \(!\(task \|\| resting\) \|\| closed\) return null;/);
  assert.match(dial, /if \(!timer\.running\) return;\s*writeDismissed\(""\);\s*setDismissedId\(""\);/, "starting the timer again brings the dial back");
  assert.match(dial, /useEffect\(\(\) => \{ setMinimized\(false\); \}, \[timer\.taskId\]\)/);
});

test("overlays render in document.body above the host chrome", () => {
  assert.match(src("TaskParts.jsx"), /createPortal\([\s\S]*document\.body\)/);
  for (const file of ["TaskDrawer.jsx", "TaskOverlays.jsx"]) assert.match(src(file), /<PortalLayer>/);
  const css = src("tasks.css");
  const z = (selector) => Number(new RegExp(`${selector}\\s*\\{[^}]*z-index:\\s*(\\d+)`).exec(css)[1]);
  assert.ok(z("\\.tm-drawer") > z("\\.tm-scrim") && z("\\.tm-scrim") > 100000, "drawer and backdrop must outrank host chrome (peaks at 100000)");
});

test("graph keeps completed tasks by default; the Completed pill reflects state with Eye / EyeOff", () => {
  assert.match(src("TaskManager.jsx"), /showCompletedOnGraph, setShowCompletedOnGraph\] = useState\(true\)/);
  const manager = src("TaskManager.jsx");
  assert.doesNotMatch(manager, /Hide completed|Show completed/);
  assert.match(manager, /showCompletedOnGraph \? <Eye size=\{13\} \/> : <EyeOff size=\{13\} \/>\}Completed \{completedOnGraphCount\}/);
  const css = src("tasks.css");
  assert.match(css, /tm-completed-chip\.is-visible[^{]*\{[^}]*#ecfdf5[^}]*#047857[^}]*#a7f3d0/);
  assert.match(css, /tm-completed-chip\.is-hidden[^{]*\{[^}]*#ffffff[^}]*#64748b[^}]*#e2e8f0/);
  assert.match(src("tasks.css"), /\.tm-wire\.is-settled/);
});

test("quick-add and palette inputs strip every native focus border/ring", () => {
  assert.match(src("TaskManager.jsx"), /className="tm-quickadd-input sketchizi-quick-input"/);
  const css = src("tasks.css");
  assert.match(css, /input\.sketchizi-quick-input:focus[^{]*\{[^}]*outline: none !important; border: none !important; box-shadow: none !important/);
  assert.match(src("TaskOverlays.jsx"), /className="tm-palette-field"/);
});

test("graph is a full-bleed pan/zoom canvas with a floating HUD and a reset pill", () => {
  const views = src("TaskViews.jsx");
  const css = src("tasks.css");
  assert.match(views, /\(clientX - rect\.left - pan\.x\) \/ zoom/);
  assert.match(views, /ZOOM_MIN = 0\.5/);
  assert.match(views, /ZOOM_MAX = 1\.5/);
  assert.match(views, /addEventListener\("wheel", onWheel, \{ passive: false \}\)/);
  assert.match(css, /\.tm-graph-full \{[^}]*position: fixed; inset: 0;[^}]*width: 100vw; height: 100vh; overflow: hidden/);
  assert.match(css, /\.tm-zoom-pill \{[^}]*position: fixed; bottom: 16px; left: 16px; z-index: 30/);
  assert.match(css, /\.tm-page\.is-graph \{[^}]*pointer-events: none/);
  assert.match(css, /\.tm-page\.is-board \{ max-width: 1024px/);
});

test("Zen is unavailable on the Todo tab", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /!isWelcomeOrDashboardOpen && !isTodoTabActive && \(\s*<ZenHud/);
  assert.equal((app.match(/isTodoTabActiveRef\.current\) setIsZenMode/g) || []).length, 3);
  assert.doesNotMatch(src("TaskManager.jsx"), /ZenOverlay|setZenOpen/);
});

import { findOpenGraphPosition, placeGraphTasks, GRAPH_NEW_CARD, GRAPH_SAFE_ZONE, GRAPH_CARD_WIDTH as CARD_W, GRAPH_CARD_HEIGHT as CARD_H } from "../src/features/tasks/taskModel.js";

const VP = { width: 1440, height: 900 };
const overlaps = (a, b) => a.x < b.x + b.w + 24 && a.x + a.w + 24 > b.x && a.y < b.y + b.h + 24 && a.y + a.h + 24 > b.y;

test("findOpenGraphPosition: empty canvas -> centre of the safe visible area, clear of floating UI", () => {
  const p = findOpenGraphPosition([], { x: 0, y: 0 }, 1, VP);
  assert.ok(p.x >= GRAPH_SAFE_ZONE.left && p.x + GRAPH_NEW_CARD.w <= VP.width - GRAPH_SAFE_ZONE.right);
  assert.ok(p.y >= GRAPH_SAFE_ZONE.top && p.y + GRAPH_NEW_CARD.h <= VP.height - GRAPH_SAFE_ZONE.bottom);
});

test("findOpenGraphPosition: never overlaps existing cards and stays on screen across pan/zoom", () => {
  for (const [pan, zoom] of [[{ x: 0, y: 0 }, 1], [{ x: -300, y: -120 }, 0.5], [{ x: 150, y: 80 }, 1.5]]) {
    const tasks = [];
    for (let n = 0; n < 6; n += 1) {
      const pos = findOpenGraphPosition(tasks, pan, zoom, VP);
      const box = { ...pos, w: GRAPH_NEW_CARD.w, h: GRAPH_NEW_CARD.h };
      assert.ok(!tasks.some((t) => overlaps(box, { ...t.graphPos, w: CARD_W, h: CARD_H })), `overlap at zoom ${zoom}, n=${n}`);
      const sx = pos.x * zoom + pan.x; const sy = pos.y * zoom + pan.y;
      if (pos.x >= 0 && pos.y >= 0 && n < 3) {
        assert.ok(sx >= GRAPH_SAFE_ZONE.left - 1 && sy >= GRAPH_SAFE_ZONE.top - 1, "inside left/top safe zone");
        assert.ok((pos.x + GRAPH_NEW_CARD.w) * zoom + pan.x <= VP.width - GRAPH_SAFE_ZONE.right + 1, "inside right safe zone");
        assert.ok((pos.y + GRAPH_NEW_CARD.h) * zoom + pan.y <= VP.height - GRAPH_SAFE_ZONE.bottom + 1, "inside bottom safe zone");
      }
      tasks.push({ graphPos: pos });
    }
  }
});

test("findOpenGraphPosition: avoids a card sitting on the first-choice spot; placeGraphTasks spreads a batch", () => {
  const first = findOpenGraphPosition([], { x: 0, y: 0 }, 1, VP);
  const second = findOpenGraphPosition([{ graphPos: first }], { x: 0, y: 0 }, 1, VP);
  assert.notDeepEqual(second, first);
  const batch = placeGraphTasks([{ title: "a" }, { title: "b" }, { title: "c" }], [], { x: 0, y: 0 }, 1, VP);
  assert.equal(new Set(batch.map((t) => `${t.graphPos.x},${t.graphPos.y}`)).size, 3);
});

test("graph add flow uses the open-spot helper with the live pan/zoom", () => {
  const manager = src("TaskManager.jsx");
  assert.match(manager, /findOpenGraphPosition\(graphTasks, graphViewRef\.current\.pan, graphViewRef\.current\.zoom\)/);
  assert.match(src("TaskViews.jsx"), /viewStateRef\.current = viewRef\.current/);
});

test("timer dial card title is a clickable jump-link into the Todo tab's task drawer", () => {
  const dial = src("FloatingTimerDial.jsx");
  assert.match(dial, /<button type="button" className="tm-dialcard-title" onClick=\{\(\) => onOpenTask\?\.\(task\.id\)\}/);
  assert.match(dial, /<ArrowUpRight/);
  assert.doesNotMatch(dial, /role="tooltip"/);
  assert.match(src("tasks.css"), /\.tm-dial:hover \.tm-dialcard[^{]*\{[^}]*pointer-events: auto/);
  // The card must flip below the dial near the top of the screen and stay inside the viewport horizontally.
  assert.match(dial, /const placement = pos\.y >= CARD_FLIP_H \+ EDGE \? "above" : "below"/);
  assert.match(dial, /viewportW - EDGE - CARD_W - pos\.x/);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /const openTask = useCallback\(\(taskId\) => \{ openTodoTab\(\); requestOpenTask\(taskId\); \}/);
  assert.match(src("TaskManager.jsx"), /consumePendingTask\(\)[\s\S]*jumpRef\.current\(id\)/);
});

test("minimized timer capsule: elevated, blurred, perimeter progress ring, pulsing dot, draggable, click restores", () => {
  const dial = src("FloatingTimerDial.jsx");
  const css = src("tasks.css");
  assert.match(dial, /pathLength="100"/);
  assert.match(dial, /onChipPointerMove/);
  assert.match(dial, /setMinimized\(false\)/);
  assert.match(css, /\.tm-dial-chip \{[^}]*backdrop-filter: blur\(12px\)[^}]*box-shadow: 0 8px 24px -4px rgba\(15, 23, 42, \.14\), 0 2px 6px -1px rgba\(15, 23, 42, \.08\)/);
  assert.match(css, /\.tm-dial-chip-dot \{[^}]*width: 8px; height: 8px/);
  assert.match(css, /\.tm-dial-chip\.is-running \.tm-dial-chip-dot \{[^}]*animation: tm-chip-pulse/);
});

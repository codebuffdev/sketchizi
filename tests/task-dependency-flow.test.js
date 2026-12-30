import test from "node:test";
import assert from "node:assert/strict";
import { getBlockerMap, getBlockers, isBlocked } from "../src/features/tasks/taskModel.js";
import { TASK_STORAGE_KEY, createTaskStore, selectBlockerMap } from "../src/features/tasks/taskStore.js";

const MIN = 60000;
const memoryStorage = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), raw: () => m.get(TASK_STORAGE_KEY) }; };
const clock = (start = 1_700_000_000_000) => { let t = start; const fn = () => t; fn.advance = (ms) => { t += ms; }; return fn; };
/** Store with task1 -> task2 already linked unless `link: false`. */
function setup({ link = true, storage = memoryStorage(), now = clock() } = {}) {
  const store = createTaskStore({ storage, now });
  const a = store.actions.addTask({ title: "task1" });
  const b = store.actions.addTask({ title: "task2" });
  if (link) store.actions.connect(a.id, b.id);
  return { store, a, b, now, storage, s: () => store.getState(), act: store.actions };
}

// ---------------------------------------------------------------- 1. blocked task vs. the timer
test("linking task1 -> task2 stops task2's running timer and says why", () => {
  const { act, a, b, s, now } = setup({ link: false });
  act.startTimer(b.id);
  now.advance(3 * MIN);
  assert.equal(s().timer.running, true);
  act.connect(a.id, b.id);
  assert.equal(s().timer.taskId, null, "timer is cleared");
  assert.equal(s().timer.running, false);
  assert.equal(s().notice.message, "Paused task2: it now waits for task1");
  assert.equal(s().tasks.find((t) => t.id === b.id).focusMinutes, 3, "time already worked is kept");
  assert.equal(isBlocked(b.id, s().tasks, s().edges), true);
});

test("linking also clears a PAUSED timer on the newly blocked task", () => {
  const { act, a, b, s } = setup({ link: false });
  act.startTimer(b.id);
  act.pauseTimer();
  assert.equal(s().timer.taskId, b.id);
  act.connect(a.id, b.id);
  assert.equal(s().timer.taskId, null);
  assert.match(s().notice.message, /^Paused task2/);
});

test("linking from an already-DONE upstream does not block or stop anything", () => {
  const { act, a, b, s } = setup({ link: false });
  act.setStatus(a.id, "DONE");
  act.startTimer(b.id);
  act.connect(a.id, b.id);
  assert.equal(s().timer.taskId, b.id);
  assert.equal(s().timer.running, true);
  assert.equal(s().notice.message, "Link added");
});

test("a blocked task cannot start its timer from any entry point, and the toast names the blocker", () => {
  const { act, b, s } = setup();
  for (const attempt of [() => act.startTimer(b.id), () => act.toggleTimer(b.id)]) {
    const r = attempt();
    assert.equal(r.ok, false);
    assert.equal(r.reason, "Blocked by: task1");
    assert.equal(s().timer.taskId, null);
    assert.equal(s().notice.message, "Blocked by: task1");
  }
});

test("unrelated upstream tasks do not block; every blocker is named", () => {
  const { act, a, b, s } = setup();
  const c = act.addTask({ title: "task3" });
  act.connect(c.id, b.id);
  assert.equal(act.startTimer(b.id).reason, "Blocked by: task1, task3");
  assert.equal(act.startTimer(a.id).ok, true, "the upstream task itself is free to start");
  assert.equal(s().timer.taskId, a.id);
});

test("a blocked task cannot be completed or started via status; re-opening to To Do is fine", () => {
  const { act, a, b, s } = setup();
  assert.equal(act.toggleDone(b.id).ok, false);
  assert.equal(act.setStatus(b.id, "DONE").reason, "Can't complete yet — blocked by: task1");
  assert.equal(act.setStatus(b.id, "IN_PROGRESS").reason, "Blocked by: task1");
  assert.equal(s().tasks.find((t) => t.id === b.id).status, "TODO");
  act.setStatus(a.id, "DONE");
  assert.equal(act.setStatus(b.id, "DONE").ok, true);
});

test("the dial's complete button also respects the guard", () => {
  const { act, a, b, s } = setup({ link: false });
  act.startTimer(b.id);
  act.connect(a.id, b.id);   // stops the timer
  act.startTimer(a.id);
  assert.equal(act.completeActiveTask().ok, true);
  assert.equal(s().tasks.find((t) => t.id === a.id).status, "DONE");
});

test("a persisted timer on a blocked task (older build) is never resumed after reload", () => {
  const storage = memoryStorage();
  const first = setup({ link: false, storage });
  first.act.startTimer(first.b.id);
  // Simulate legacy data: add the edge straight into storage while task2 is on the clock.
  const saved = JSON.parse(storage.raw());
  saved.edges = [{ id: "e-legacy", from: first.a.id, to: first.b.id }];
  storage.setItem(TASK_STORAGE_KEY, JSON.stringify(saved));
  const reloaded = createTaskStore({ storage, now: first.now });
  assert.equal(reloaded.getState().timer.taskId, null);
  assert.equal(reloaded.getState().timer.running, false);
});

// ---------------------------------------------------------------- 2. completing task1 unlocks task2
test("checking off task1 unlocks task2 everywhere; unchecking re-blocks it", () => {
  const { act, a, b, s } = setup();
  assert.equal(selectBlockerMap(s()).has(b.id), true);
  const r = act.toggleDone(a.id);
  assert.deepEqual(r.unlocked, [b.id]);
  assert.equal(selectBlockerMap(s()).has(b.id), false, "badge source is empty immediately");
  assert.equal(act.startTimer(b.id).ok, true, "play works right away");
  act.pauseTimer();
  act.toggleDone(a.id);                       // back to incomplete
  assert.equal(selectBlockerMap(s()).has(b.id), true);
  assert.equal(s().timer.taskId, null, "re-blocking also takes task2 off the clock");
  assert.match(s().notice.message, /^Paused task2: it now waits for task1$/);
});

test("completing task1 with no timer involved raises an 'unlocked' toast with a Start action", () => {
  const { act, a, b, s } = setup();
  act.toggleDone(a.id);
  assert.equal(s().notice.message, "task2 can start now");
  assert.deepEqual(s().notice.action, { label: "Start", taskId: b.id });
  assert.equal(s().timer.taskId, null, "nothing is loaded when task1 was not the active task");
});

test("task1 active when completed: task2 is queued (paused) with a one-click Start", () => {
  const { act, a, b, s, now } = setup();
  act.startTimer(a.id);
  now.advance(5 * MIN);
  act.toggleDone(a.id);
  assert.equal(s().timer.taskId, b.id, "task2 is loaded into the timer");
  assert.equal(s().timer.running, false, "queued, not auto-started");
  assert.equal(s().timer.elapsedMs, 0);
  assert.equal(s().tasks.find((t) => t.id === a.id).focusMinutes, 5);
  assert.equal(s().notice.message, "task1 done, task2 is next");
  assert.equal(s().notice.action.label, "Start");
  act.startTimer(s().notice.action.taskId);   // what the toast button does
  assert.equal(s().timer.running, true);
  assert.equal(s().timer.taskId, b.id);
});

test("auto-start next task: task2 starts running by itself", () => {
  const { act, a, b, s } = setup();
  act.setAutoStartNext(true);
  act.startTimer(a.id);
  act.toggleDone(a.id);
  assert.equal(s().timer.taskId, b.id);
  assert.equal(s().timer.running, true);
  assert.equal(s().notice.message, "task1 done, started task2");
  assert.equal(s().notice.action, null);
});

test("completing the active task from the dial advances the same way", () => {
  const { act, a, b, s } = setup();
  act.startTimer(a.id);
  const r = act.completeActiveTask();
  assert.deepEqual(r.unlocked, [b.id]);
  assert.equal(s().timer.taskId, b.id);
  assert.equal(s().timer.running, false);
});

test("auto-advance respects the timer's mode and Pomodoro length", () => {
  const { act, a, b, s } = setup();
  act.setPomodoroMinutes(45);
  act.startTimer(a.id);
  act.toggleDone(a.id);
  assert.equal(s().timer.pomodoroMinutes, 45);
  assert.equal(s().timer.mode, "Pomodoro");
});

test("only fully-unblocked downstream tasks advance; a second open blocker keeps it locked", () => {
  const { act, a, b, s } = setup();
  const c = act.addTask({ title: "task3" });
  act.connect(c.id, b.id);
  act.startTimer(a.id);
  const r = act.toggleDone(a.id);
  assert.deepEqual(r.unlocked, []);
  assert.equal(s().timer.taskId, null, "task2 still waits on task3");
  assert.equal(isBlocked(b.id, s().tasks, s().edges), true);
  act.toggleDone(c.id);
  assert.equal(isBlocked(b.id, s().tasks, s().edges), false);
});

test("several tasks unlocked at once: the highest priority one is queued", () => {
  const { act, a, s } = setup({ link: false });
  const low = act.addTask({ title: "low", priority: 3 });
  const urgent = act.addTask({ title: "urgent", priority: 0 });
  act.connect(a.id, low.id);
  act.connect(a.id, urgent.id);
  act.startTimer(a.id);
  act.toggleDone(a.id);
  assert.equal(s().timer.taskId, urgent.id);
  assert.equal(s().notice.action.taskId, urgent.id);
});

test("a task with its own DONE downstream is not resurrected or queued", () => {
  const { act, a, b, s } = setup({ link: false });
  act.setStatus(b.id, "DONE");
  act.connect(a.id, b.id);
  act.startTimer(a.id);
  act.toggleDone(a.id);
  assert.equal(s().timer.taskId, null);
});

// ---------------------------------------------------------------- 3. graph edges
test("self-links, duplicates and cycles are refused with a toast and leave the graph untouched", () => {
  const { act, a, b, s } = setup();
  const c = act.addTask({ title: "task3" });
  act.connect(b.id, c.id);
  const before = s().edges.length;
  for (const [from, to, reason] of [
    [a.id, a.id, "A task can't depend on itself."],
    [a.id, b.id, "Already connected."],
    [b.id, a.id, "That would create a circular dependency."],        // A -> B -> A
    [c.id, a.id, "That would create a circular dependency."],        // A -> B -> C -> A
  ]) {
    const r = act.connect(from, to);
    assert.equal(r.ok, false);
    assert.equal(s().notice.message, reason);
  }
  assert.equal(s().edges.length, before);
});

test("removing the wire unlocks task2 immediately and says so", () => {
  const { act, b, s } = setup();
  assert.equal(isBlocked(b.id, s().tasks, s().edges), true);
  const r = act.removeEdge(s().edges[0].id);
  assert.deepEqual(r.unlocked, [b.id]);
  assert.equal(isBlocked(b.id, s().tasks, s().edges), false);
  assert.equal(s().notice.message, "Link removed");
  assert.equal(s().notice.action.label, "Undo");
  assert.equal(act.startTimer(b.id).ok, true);
});

test("Undo puts a removed link back as it was, unless it would now close a circle; a running timer is never offered away", () => {
  const { act, a, b, s } = setup();
  const [edge] = s().edges;
  act.removeEdge(edge.id);
  act.restoreEdge(s().notice.action.edge);
  assert.deepEqual(s().edges, [edge]);
  act.removeEdge(edge.id);
  act.connect(b.id, a.id);
  act.restoreEdge(edge);
  assert.deepEqual(s().edges.map((e) => e.from), [b.id]);
  const other = act.addTask({ title: "other" });
  act.startTimer(other.id);
  act.toggleDone(b.id);
  assert.equal(s().notice.message, "task1 can start now");
  assert.equal(s().notice.action, null);
});

test("deleting the upstream task unlocks the downstream one", () => {
  const { act, a, b, s } = setup();
  act.deleteTask(a.id);
  assert.equal(isBlocked(b.id, s().tasks, s().edges), false);
  assert.match(s().notice.message, /^Task deleted\. task2 can start now$/);
});

// ---------------------------------------------------------------- 4. one shared definition
test("selectBlockerMap is the shared selector: stable between unrelated updates, fresh after edges/status change", () => {
  const { act, a, b, s } = setup();
  const m1 = selectBlockerMap(s());
  act.setPomodoroMinutes(30);                     // unrelated state change (timer only)
  assert.equal(selectBlockerMap(s()), m1, "same reference -> no render loops, no recompute");
  act.toggleDone(a.id);
  assert.notEqual(selectBlockerMap(s()), m1);
  assert.deepEqual([...selectBlockerMap(s()).keys()], []);
  assert.deepEqual(m1.get(b.id).map((t) => t.title), ["task1"]);
  assert.deepEqual(getBlockers(b.id, s().tasks, s().edges), []);
});

test("getBlockerMap: DONE downstream is not blocked; duplicates collapse; ignores dangling edges", () => {
  const tasks = [{ id: "a", status: "TODO", title: "a" }, { id: "b", status: "DONE", title: "b" }, { id: "c", status: "TODO", title: "c" }];
  const edges = [{ id: "1", from: "a", to: "b" }, { id: "2", from: "a", to: "c" }, { id: "3", from: "a", to: "c" }, { id: "4", from: "zzz", to: "c" }];
  const map = getBlockerMap(tasks, edges);
  assert.deepEqual([...map.keys()], ["c"]);
  assert.equal(map.get("c").length, 1);
});

test("notice lifecycle: dismiss only clears the matching toast; notices are not persisted", () => {
  const { act, b, s, storage } = setup();
  act.startTimer(b.id);
  const { id } = s().notice;
  act.dismissNotice(id + 99);
  assert.ok(s().notice);
  act.dismissNotice(id);
  assert.equal(s().notice, null);
  act.startTimer(b.id);
  assert.doesNotMatch(storage.raw(), /Blocked by/);
});

// ---------------------------------------------------------------- UI contract guards (source-level)
// The behaviour above is exercised on the real store; these pin the wiring so a view can't quietly
// regress to its own blocked logic or lose the arrowheads. (The real components were also driven in Chromium.)
import { readFileSync } from "node:fs";
const src = (name) => readFileSync(new URL(`../src/features/tasks/${name}`, import.meta.url), "utf8");

test("List, Board and Graph read blockers from the one shared map; none computes its own", () => {
  const views = src("TaskViews.jsx");
  assert.doesNotMatch(views, /getBlockers\(|isBlocked\(|blockedIdSet\(/, "views must not re-derive blocked state");
  assert.equal((views.match(/blockerMap\.get\(task\.id\)/g) || []).length, 3, "row, card and graph node all use the shared map");
  assert.match(src("TaskManager.jsx"), /useBlockerMap\(\)/);
  assert.match(src("useTaskStore.js"), /selectBlockerMap/);
  for (const f of ["FocusButton.jsx", "TaskDrawer.jsx"]) assert.match(src(f), /useBlockers\(/, `${f} uses the shared hook`);
  assert.doesNotMatch(src("TaskDrawer.jsx"), /getBlockers\(/);
});

test("every blocked surface shows the pill / lock and keeps the click so it can explain itself", () => {
  const views = src("TaskViews.jsx");
  assert.equal((views.match(/<BlockedPill/g) || []).length, 3, "List, Board and Graph show the pill");
  assert.equal((views.match(/lockedHint=/g) || []).length, 3, "List, Board and Graph checkboxes are locked with a hint");
  const ring = src("FocusButton.jsx");
  assert.match(ring, /aria-disabled=\{blocked \|\| undefined\}/);
  assert.match(ring, /Blocked by: /);
  assert.doesNotMatch(ring, /disabled=\{done \|\| blocked\}/, "must stay clickable so the click raises the toast");
});

test("graph: directional arrowheads (marker-end) land on the target input port", () => {
  const views = src("TaskViews.jsx");
  assert.match(views, /<marker[^>]*id=\{id\}[^>]*orient="auto"/);
  assert.match(views, /markerEnd=\{`url\(#\$\{head\}\)`\}/);
  assert.match(views, /markerEnd="url\(#tm-arrow-live\)"/);
  assert.match(views, /bezierPath\(a\.x, a\.y, b\.x - ARROW_GAP, b\.y\)/);
  for (const state of ["", "is-settled", "is-hover", "is-live"]) assert.match(src("tasks.css"), new RegExp(`\\.tm-arrow${state ? `\\.${state}` : ""} path`));
});

test("the toast is store-driven and mounted app-wide, so it shows even when only the dial is on screen", () => {
  assert.doesNotMatch(src("TaskManager.jsx"), /<Toast/);
  assert.match(src("TaskManager.jsx"), /taskActions\.notify\(message\)/);
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /<TaskNoticeHost isDarkTheme=\{isDarkTheme\} \/>/);
  assert.match(src("TaskNoticeHost.jsx"), /taskActions\.startTimer\(action\.taskId\)/);
});

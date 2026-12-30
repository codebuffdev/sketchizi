import test from "node:test";
import assert from "node:assert/strict";
import { TASK_STORAGE_KEY, createTaskStore } from "../src/features/tasks/taskStore.js";
import { createTask, formatDay, parseQuickAdd } from "../src/features/tasks/taskModel.js";
import { breakMinutes, timerDisplayMs, workToday } from "../src/features/tasks/taskTimer.js";
import { timerWords } from "../src/features/tasks/timerWords.js";
import { groupByDay } from "../src/features/tasks/weekModel.js";

const MIN = 60000;
const NOON = new Date(2026, 11, 30, 12).getTime(); // a Wednesday
function setup(titles = ["A"], storage = new Map()) {
  let at = NOON;
  const now = () => at, box = { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  const store = createTaskStore({ storage: box, now });
  const ids = titles.map((title) => store.actions.addTask({ title }).id);
  const pass = (minutes) => { at += minutes * MIN; store.actions.tick(); };
  return { store, storage, box, now, pass, ids, act: store.actions, timer: () => store.getState().timer, task: (index = 0) => store.getState().tasks[index] };
}

test("a Pomodoro ends with a break on offer; the break ends with the work on offer, and is not logged as work", () => {
  const { store, pass, ids, act, timer, task, now } = setup();
  act.startTimer(ids[0]);
  pass(25);
  assert.deepEqual([timer().phase, timer().running, timer().taskId, task().pomodorosCompleted, task().focusMinutes], ["over", false, ids[0], 1, 25]);
  assert.deepEqual([store.getState().lastEvent.type, store.getState().lastEvent.title], ["pomodoro-complete", "A"]);
  assert.equal(timerWords(timer(), now()).next, "Take 5 minutes");
  act.startBreak();
  assert.equal(timerDisplayMs(timer(), now()), 5 * MIN);
  pass(4);
  assert.equal(timer().phase, "break");
  pass(1);
  assert.deepEqual([timer().phase, timer().running, store.getState().lastEvent.type], ["back", false, "break-complete"]);
  assert.equal(task().focusMinutes, 25);
  act.toggleTimer(ids[0]);
  assert.deepEqual([timer().phase, timer().running, timerDisplayMs(timer(), now())], ["focus", true, 25 * MIN]);
});

test("the fourth break of a day is long, the fifth short again, and a new day starts at zero", () => {
  const { pass, ids, act, timer, now } = setup();
  const breaks = [];
  for (let round = 0; round < 5; round += 1) { act.startTimer(ids[0]); pass(25); breaks.push(breakMinutes(timer())); }
  assert.deepEqual(breaks, [5, 5, 5, 15, 5]);
  assert.deepEqual([workToday(timer(), now()).count, workToday(timer(), now()).minutes], [5, 125]);
  pass(24 * 60);
  assert.equal(workToday(timer(), now()).count, 0);
  act.startTimer(ids[0]); pass(25);
  assert.equal(breakMinutes(timer()), 5);
});

test("the task can be ticked off when its time is up, and the break is still there", () => {
  const { pass, ids, act, timer, task, box, now } = setup();
  act.startTimer(ids[0]);
  pass(25);
  act.completeActiveTask();
  assert.deepEqual([task().status, task().focusMinutes, timer().phase, timer().taskId], ["DONE", 25, "over", null]);
  act.startBreak();
  assert.equal(createTaskStore({ storage: box, now }).getState().timer.phase, "break", "a reload keeps it");
  pass(5);
  assert.deepEqual([timer().phase, timer().running, timerWords(timer(), now())], ["focus", false, null]);
});

test("a task unlocked in a break waits for its end, also with 'start the next by itself'", () => {
  const { pass, ids, act, timer, now } = setup(["A", "B"]);
  act.connect(ids[0], ids[1]);
  act.setAutoStartNext(true);
  act.startTimer(ids[0]);
  pass(25);
  act.startBreak();
  pass(1);
  act.toggleDone(ids[0]);
  assert.deepEqual([timer().phase, timer().running, timer().taskId, timerDisplayMs(timer(), now())], ["break", true, ids[1], 4 * MIN]);
});

test("starting any task in a break ends the break; Stop keeps the minutes so far", () => {
  const { pass, ids, act, timer, task } = setup(["A", "B"]);
  act.startTimer(ids[0]); pass(25); act.startBreak(); pass(2);
  act.toggleTimer(ids[1]);
  assert.deepEqual([timer().phase, timer().taskId, timer().elapsedMs], ["focus", ids[1], 0]);
  pass(7);
  act.stopTimer();
  assert.deepEqual([timer().taskId, task(1).focusMinutes, task(1).pomodorosCompleted, timer().today.minutes, timer().today.count], [null, 7, 0, 32, 1]);
});

test("another length while it runs: the time so far counts if it fits, else it starts again", () => {
  const { pass, ids, act, timer, task, now } = setup();
  act.startTimer(ids[0]); pass(20);
  act.pickTimerLength(45);
  assert.deepEqual([timer().running, timerDisplayMs(timer(), now()), task().focusMinutes], [true, 25 * MIN, 0]);
  act.pickTimerLength(15);
  assert.deepEqual([timer().running, timerDisplayMs(timer(), now()), task().focusMinutes], [true, 15 * MIN, 20]);
  act.pickTimerLength("Stopwatch");
  assert.deepEqual([timer().running, timer().mode, timerDisplayMs(timer(), now())], [true, "Stopwatch", 0]);
  act.pickTimerLength(60);
  assert.deepEqual([timer().running, timer().mode, timer().pomodoroMinutes], [true, "Pomodoro", 60]);
});

test("two browser tabs do not log the same Pomodoro twice; one that ended while the app was closed has its own time", () => {
  const storage = new Map(), one = setup(["A"], storage);
  one.act.startTimer(one.ids[0]);
  const two = createTaskStore({ storage: one.box, now: one.now });
  one.pass(25);
  two.actions.tick();
  assert.equal(two.getState().tasks[0].sessions.length, 1);
  assert.equal(two.getState().lastEvent, null, "only one tab sounds");
  one.act.startTimer(one.ids[0]);
  one.pass(300);
  assert.equal(one.store.getState().lastEvent.at, NOON + 50 * MIN);
  assert.equal(one.task().sessions[1].date, new Date(NOON + 50 * MIN).toISOString());
});

test("a list saved by the version before is read as it is", () => {
  const storage = new Map([[TASK_STORAGE_KEY, JSON.stringify({ version: 1, tasks: [{ id: "a", title: "A" }], timer: { taskId: "a", mode: "Pomodoro", running: true, startedAt: NOON - 5 * MIN, elapsedMs: 0, pomodoroMinutes: 25 } })]]);
  const { timer, now } = setup([], storage);
  assert.deepEqual([timer().phase, timer().running, timerDisplayMs(timer(), now())], ["focus", true, 20 * MIN]);
});

test("a weekday and a time at the end of a new task are its day and time", () => {
  const read = (text, options) => { const { title, dueDate, timeSlot = "" } = parseQuickAdd(text, 2, { now: NOON, ...options }); return [title, dueDate, timeSlot]; };
  assert.deepEqual(read("Call Leo friday 14:00"), ["Call Leo", "2027-01-01", "14:00"]);
  assert.deepEqual(read("Swim on Saturday at 9:00 p1"), ["Swim", "2027-01-02", "09:00"]);
  assert.deepEqual(read("Standup wednesday"), ["Standup", "2027-01-06", ""]);
  assert.deepEqual(read("Lunch 12:30 tomorrow"), ["Lunch", "Tomorrow", "12:30"]);
  assert.deepEqual(read("Plan the friday party"), ["Plan the friday party", "", ""]);
  assert.deepEqual(read("friday"), ["friday", "", ""]);
  assert.deepEqual(read("Call Leo friday", { days: false }), ["Call Leo friday", "", ""]);
});

test("the list goes by day: late, today, the next days, any day", () => {
  const task = (id, dueDate, more) => createTask({ id, title: id, dueDate, ...more });
  const groups = groupByDay([task("free", ""), task("sat", "2027-01-02"), task("old", "2026-12-21"), task("older", "2026-12-20"), task("now", "2026-12-30"), task("main", "2026-12-30", { priority: 0 }), task("done", "2026-12-30", { status: "DONE" }), task("thu", "2026-12-31")], NOON);
  assert.deepEqual(groups.map((group) => [group.id, group.tasks.map((item) => item.id)]), [["late", ["older", "old"]], ["today", ["main", "now"]], ["next", ["thu", "sat"]], ["any", ["free"]]]);
  assert.deepEqual([formatDay("2026-12-31", NOON), formatDay("2026-12-30", NOON), formatDay("", NOON)], ["Tomorrow", "Today", ""]);
  assert.equal(formatDay("2027-01-02", NOON), new Date(2027, 0, 2).toLocaleDateString(undefined, { weekday: "short" }));
});

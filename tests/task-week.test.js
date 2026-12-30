import test from "node:test";
import assert from "node:assert/strict";
import { createTask, formatDue, isDueToday, parseQuickAdd, shiftDate } from "../src/features/tasks/taskModel.js";
import { TASK_STORAGE_KEY, createTaskStore } from "../src/features/tasks/taskStore.js";
import { boardColumns, inDayOrder, isLate, planWeek, weekStart } from "../src/features/tasks/weekModel.js";

const at = (...parts) => new Date(...parts).getTime();
const WEDNESDAY = at(2026, 11, 30, 10);
const memory = (data) => {
  const map = new Map(data ? [[TASK_STORAGE_KEY, JSON.stringify(data)]] : []);
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), saved: () => JSON.parse(map.get(TASK_STORAGE_KEY)) };
};
const storeAt = (time, data) => { const clock = { time }; const storage = memory(data); return { clock, storage, store: createTaskStore({ storage, now: () => clock.time }) }; };

test("a week starts on Monday, also from a Sunday, over New Year and when the clocks change", () => {
  assert.equal(weekStart(WEDNESDAY), "2026-12-28");
  assert.equal(weekStart(at(2027, 0, 3, 23, 59)), "2026-12-28", "Sunday belongs to the week before it");
  assert.equal(weekStart(at(2027, 0, 4, 0, 0)), "2027-01-04");
  assert.equal(weekStart(WEDNESDAY, 1), "2027-01-04");
  assert.equal(weekStart(WEDNESDAY, -1), "2026-12-21");
  for (let day = 0; day < 400; day += 1) assert.equal(shiftDate(shiftDate("2026-01-01", day), -day), "2026-01-01");
});

test("today and tomorrow are saved as dates, so they do not follow the calendar", () => {
  const { clock, storage, store } = storeAt(WEDNESDAY);
  const task = store.actions.addTask(parseQuickAdd("Send the bill today"));
  const next = store.actions.addTask(parseQuickAdd("Call Leo tomorrow"));
  assert.deepEqual([task.dueDate, next.dueDate], ["2026-12-30", "2026-12-31"]);
  store.actions.setDueDate(task.id, "Tomorrow");
  assert.equal(storage.saved().tasks[0].dueDate, "2026-12-31");
  assert.equal(formatDue("2026-12-31", clock.time), "Tomorrow");
  clock.time = at(2026, 11, 31, 9);
  assert.equal(formatDue("2026-12-31", clock.time), "Today");
  assert.equal(isDueToday(store.getState().tasks[0], clock.time), true);
  clock.time = at(2027, 0, 1, 9);
  assert.equal(isDueToday(store.getState().tasks[0], clock.time), false);
});

test("tasks saved with the words get the date once, and keep everything else", () => {
  const old = { version: 1, tasks: [{ id: "a", title: "A", dueDate: "Today", notes: "n" }, { id: "b", title: "B", dueDate: "Tomorrow" }, { id: "c", title: "C", dueDate: "2026-01-02" }, { id: "d", title: "D" }], edges: [{ id: "e", from: "a", to: "b" }], prefs: { view: "week" }, meta: { legacyImported: true } };
  const { clock, storage, store } = storeAt(WEDNESDAY, old);
  assert.deepEqual(storage.saved().tasks.map((task) => task.dueDate), ["2026-12-30", "2026-12-31", "2026-01-02", ""]);
  assert.equal(storage.saved().tasks[0].notes, "n");
  assert.equal(storage.saved().edges.length, 1);
  assert.equal(store.getState().prefs.view, "week");
  clock.time = at(2027, 0, 5);
  store.actions.rehydrate();
  assert.equal(store.getState().tasks[0].dueDate, "2026-12-30", "opening it later does not move it");
  storage.setItem(TASK_STORAGE_KEY, JSON.stringify(old));   // another tab with the older version
  store.actions.rehydrate();
  assert.equal(storage.saved().tasks[0].dueDate, "2027-01-05");
});

test("a time at the start or the end is the time; elsewhere, or not a time, it is part of the title", () => {
  assert.deepEqual(parseQuickAdd("14:00 Call Leo p0"), { title: "Call Leo", priority: 0, tag: "", dueDate: "", timeSlot: "14:00" });
  assert.equal(parseQuickAdd("9:30 Swim").timeSlot, "09:30");
  assert.deepEqual([parseQuickAdd("Meet at 14:00").title, parseQuickAdd("Meet at 14:00").timeSlot], ["Meet", "14:00"]);
  for (const text of ["The 14:00 train", "16:9 poster", "25:00 run", "14:00"]) { const got = parseQuickAdd(text); assert.equal(got.title, text); assert.equal("timeSlot" in got, false); }
  assert.equal(parseQuickAdd("Plan tomorrow", 2, { days: false }).title, "Plan tomorrow");
  assert.equal(createTask({ title: "a", timeSlot: "12:30" }).timeSlot, "12:30");
  for (const timeSlot of ["24:00", "9:30", "noon", 9]) assert.equal(createTask({ title: "a", timeSlot }).timeSlot, null);
});

test("each task is on its day; the main one first, then by time", () => {
  const tasks = [
    createTask({ id: "late", title: "late", dueDate: "2026-12-20" }), createTask({ id: "past", title: "past", dueDate: "2026-12-20", status: "DONE" }),
    createTask({ id: "plain", title: "plain", dueDate: "2026-12-30" }), createTask({ id: "noon", title: "noon", dueDate: "2026-12-30", timeSlot: "12:00" }),
    createTask({ id: "nine", title: "nine", dueDate: "2026-12-30", timeSlot: "09:00", status: "DONE" }), createTask({ id: "main", title: "main", dueDate: "2026-12-30", priority: 0 }),
    createTask({ id: "sunday", title: "sunday", dueDate: "2027-01-03" }), createTask({ id: "next", title: "next", dueDate: "2027-01-04" }),
    createTask({ id: "loose", title: "loose" }), createTask({ id: "loosedone", title: "x", status: "DONE" }), createTask({ id: "ticked", title: "y", status: "DONE" }),
  ];
  const plan = planWeek(tasks, weekStart(WEDNESDAY), WEDNESDAY, new Set(["ticked"]));
  assert.deepEqual(plan.days.map((day) => day.tasks.map((task) => task.id).join()), ["", "", "main,nine,noon,plain", "", "", "", "sunday"]);
  assert.deepEqual(plan.days.map((day) => day.isToday), [false, false, true, false, false, false, false]);
  assert.deepEqual(plan.anyDay.map((task) => task.id), ["loose", "ticked"]);
  assert.deepEqual(plan.left.map((task) => task.id), ["late"]);
  assert.equal(plan.isThisWeek, true);
  assert.equal(planWeek(tasks, weekStart(WEDNESDAY, 1), WEDNESDAY).isThisWeek, false);
  assert.deepEqual(tasks.filter((task) => isLate(task, WEDNESDAY)).map((task) => task.id), ["late"]);
  assert.deepEqual(inDayOrder([]), []);
});

test("moving what is left to today can be undone, each back to its own day", () => {
  const { store } = storeAt(WEDNESDAY);
  const ids = ["2026-12-01", "2026-12-20"].map((dueDate) => store.actions.addTask({ title: dueDate, dueDate }).id);
  const other = store.actions.addTask({ title: "other", dueDate: "2026-12-24" }).id;
  const dates = () => store.getState().tasks.map((task) => task.dueDate);
  store.actions.moveToDate(ids, "2026-12-30");
  assert.deepEqual(dates(), ["2026-12-30", "2026-12-30", "2026-12-24"]);
  const { notice } = store.getState();
  assert.equal(notice.message, "2 tasks moved to today");
  store.actions.deleteTask(other);
  store.actions.restoreDates(notice.action.dates);
  assert.deepEqual(dates(), ["2026-12-01", "2026-12-20"]);
  store.actions.moveToDate(["gone"], "2026-12-30");
  assert.deepEqual(dates(), ["2026-12-01", "2026-12-20"]);
});

test("the Board goes by day in each column, what waits comes last and the newest finished task is first", () => {
  const make = (id, more) => ({ ...createTask({ title: id }), id, ...more });
  const tasks = [
    make("any"), make("waits", { dueDate: "2026-12-30" }), make("tomorrow", { dueDate: "2026-12-31" }), make("today", { dueDate: "2026-12-30" }), make("late", { dueDate: "2026-12-21" }),
    make("doing", { status: "IN_PROGRESS" }), make("old", { status: "DONE", updatedAt: 1 }), make("new", { status: "DONE", updatedAt: 2 }),
  ];
  const columns = boardColumns(tasks, new Map([["waits", [tasks[3]]]]), WEDNESDAY);
  const ids = (list) => list.map((task) => task.id);
  assert.deepEqual(ids(columns.TODO), ["late", "today", "tomorrow", "any", "waits"]);
  assert.deepEqual(ids(columns.IN_PROGRESS), ["doing"]);
  assert.deepEqual(ids(columns.DONE), ["new", "old"]);
});

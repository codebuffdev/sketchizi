import assert from "node:assert/strict";
import test from "node:test";
import { focusTotals, keepPast, normalizePast } from "../src/features/tasks/focusLog.js";
import { TAG_COLORS, cleanTag, createTask, minutesInWords, parseMinutes, tagsOf } from "../src/features/tasks/taskModel.js";
import { TASK_STORAGE_KEY, createTaskStore } from "../src/features/tasks/taskStore.js";

const NOW = new Date(2026, 11, 31, 12).getTime(), DAY = 864e5; // a Thursday
const memory = (seed) => { const data = new Map(seed ? [[TASK_STORAGE_KEY, JSON.stringify(seed)]] : []); return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) }; };
const stretch = (id, days, duration) => ({ id, date: new Date(NOW - days * DAY).toISOString(), duration, mode: "Pomodoro" });
const task = (id, extra) => createTask({ id, title: id, ...extra }, NOW);

test("a typed tag becomes one word without #", () => {
  assert.equal(cleanTag("  ##Side  project "), "Side-project");
  assert.equal(cleanTag("   "), "");
  assert.equal(cleanTag("x".repeat(60)).length, 40);
});

test("tags are counted by group, whatever their capitals, and up to eight have a colour of their own", () => {
  const tags = tagsOf([task("a", { tag: "Work" }), task("b", { tag: "work" }), task("c", { tag: "home", status: "DONE" }), task("d")]);
  assert.deepEqual(tags.map(({ key, tag, open }) => [key, tag, open]), [["work", "Work", 2], ["home", "home", 0]]);
  const many = tagsOf("one two three four five six seven eight nine".split(" ").map((tag) => task(tag, { tag })));
  assert.equal(new Set(many.slice(0, 8).map(({ color }) => color)).size, TAG_COLORS);
  assert.ok(many.every(({ color }) => color >= 0 && color < TAG_COLORS));
});

test("focus is added up for today, the week from Monday, and in all", () => {
  const tasks = [task("a", { sessions: [stretch("1", 0, 25), stretch("2", 3, 50)] }), task("b", { sessions: [stretch("3", 4, 60)] })]; // Monday, Sunday
  assert.deepEqual(focusTotals({ tasks, meta: {} }, NOW), { today: 25, week: 75, all: 135 });
});

test("the time of a deleted task is kept once, also when the task comes back", () => {
  const a = task("a", { sessions: [stretch("1", 0, 25)] }), b = task("b");
  const past = keepPast([], [a, b], [b], "me");
  assert.deepEqual(past.map(({ id, duration, owner }) => [id, duration, owner]), [["1", 25, "me"]]);
  assert.equal(keepPast(past, [a, b], [b], "me"), past);
  assert.equal(focusTotals({ tasks: [a, b], past, meta: { owner: "me" } }, NOW).all, 25);
  assert.equal(focusTotals({ tasks: [], past, meta: { owner: "you" } }, NOW).all, 0);
  assert.deepEqual(normalizePast([null, { id: "x" }, { id: "y", date: "2026", duration: -1 }]), []);
});

test("the store keeps the time through delete, clear, a list from another device, a sign-in and a reload", () => {
  const storage = memory({ version: 1, tasks: ["a", "b", "c"].map((id, index) => task(id, { sessions: [stretch(id, 0, 10 * (index + 1))] })), edges: [], meta: {} });
  const store = createTaskStore({ storage, now: () => NOW });
  const all = (from = store) => focusTotals(from.getState(), NOW).all;
  store.actions.deleteTask("a");
  store.actions.applyList({ tasks: store.getState().tasks, edges: [] }, "me"); // signed in: the list joins the account
  assert.equal(all(), 60);
  store.actions.applyList({ tasks: store.getState().tasks.filter(({ id }) => id !== "b"), edges: [] }); // deleted elsewhere
  store.actions.setStatus("c", "DONE");
  store.actions.clearCompleted();
  assert.equal(all(), 60);
  assert.equal(all(createTaskStore({ storage, now: () => NOW })), 60);
  store.actions.applyList({ tasks: [], edges: [] }, "you"); // somebody else on this browser
  assert.equal(all(), 0);
  store.actions.applyList({ tasks: [], edges: [] }, "me");
  assert.equal(all(), 60);
});

test("a tag is set, changed and taken away on a task", () => {
  const store = createTaskStore({ storage: memory(), now: () => NOW });
  const { id } = store.actions.addTask({ title: "x" });
  store.actions.setTag(id, "#big idea");
  assert.equal(store.getState().tasks[0].tag, "big-idea");
  store.actions.setTag(id, "");
  assert.equal(store.getState().tasks[0].tag, "");
});

test("a length is understood in minutes and in hours", () => {
  const known = { "90": 90, "2h": 120, "2 hours": 120, "1.5h": 90, "1,5 h": 90, "1h 30m": 90, "1h30": 90, "1:30": 90, "0:45": 45, "45 min": 45, " 25m ": 25 };
  for (const [typed, minutes] of Object.entries(known)) assert.equal(parseMinutes(typed), minutes, typed);
  for (const typed of ["", "h", "soon", "0", "-5", "1:75", "2h 3h"]) assert.equal(parseMinutes(typed), null, typed);
  assert.deepEqual([1, 25, 60, 90, 120, 121].map(minutesInWords), ["1 minute", "25 minutes", "1 hour", "1 hour 30 minutes", "2 hours", "2 hours 1 minute"]);
});

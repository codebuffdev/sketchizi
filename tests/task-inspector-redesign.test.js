import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTaskStore } from "../src/features/tasks/taskStore.js";
import { eligibleBlockers, nextWeekDate, localDateString } from "../src/features/tasks/taskModel.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../src/features/tasks");
const src = (f) => readFileSync(join(dir, f), "utf8");

function seeded() {
  const store = createTaskStore({ storage: null, now: () => 1_700_000_000_000 });
  const a = store.actions.addTask({ title: "A" });
  const b = store.actions.addTask({ title: "B" });
  const c = store.actions.addTask({ title: "C" });
  return { store, a, b, c };
}

test("eligibleBlockers excludes self, already-linked and circular candidates", () => {
  const { store, a, b, c } = seeded();
  store.actions.connect(a.id, b.id); // B waits on A
  const { tasks, edges } = store.getState();
  assert.deepEqual(eligibleBlockers(tasks, edges, b.id).map((t) => t.title), ["C"], "A is linked, B is self");
  assert.deepEqual(eligibleBlockers(tasks, edges, a.id).map((t) => t.title), ["C"], "B would close A -> B -> A");
  assert.deepEqual(eligibleBlockers(tasks, edges, c.id).map((t) => t.title).sort(), ["A", "B"]);
});

test("linking a blocker blocks the task and stops its running timer; unlinking frees it", () => {
  const { store, a, b } = seeded();
  store.actions.startTimer(b.id);
  assert.equal(store.getState().timer.running, true);
  store.actions.connect(a.id, b.id);
  assert.equal(store.getState().timer.running, false, "newly blocked task leaves the clock");
  assert.equal(store.getState().timer.taskId, null);
  assert.equal(store.actions.startTimer(b.id).ok, false);
  const edge = store.getState().edges[0];
  store.actions.removeEdge(edge.id);
  assert.equal(store.actions.startTimer(b.id).ok, true);
});

test("nextWeekDate is seven calendar days out", () => {
  const base = new Date(2026, 11, 28, 15).getTime();
  assert.equal(nextWeekDate(base), "2027-01-04");
  assert.match(nextWeekDate(), /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(nextWeekDate(base), localDateString(base));
});

test("Inspector contract: borderless title, 2-by-2 strip, no native selects, no number box, jump chip, link menu", () => {
  const drawer = src("TaskDrawer.jsx");
  const css = src("tasks.css");
  assert.doesNotMatch(drawer, /<select/, "no native OS select");
  assert.doesNotMatch(drawer, /PomodoroDurationPicker|tm-stats|<dl/, "no custom-minutes box or 3-stat grid");
  assert.match(drawer, /tm-title-input/);
  assert.match(css, /\.tm-title-input\s*\{[^}]*border:\s*0[^}]*background:\s*transparent/);
  assert.match(css, /\.tm-props\s*\{[^}]*repeat\(2,/);
  assert.equal((drawer.match(/<PropPopover/g) || []).length, 3, "Status, Priority, Due");
  assert.match(drawer, /onOpenTask\?\.\(b\.id\)/, "blocker chip jumps to the blocker");
  assert.match(drawer, /eligibleBlockers\(/);
  assert.match(drawer, /taskActions\.connect\(from, task\.id\)/);
  assert.match(drawer, /taskActions\.removeEdge\(edge\.id\)/);
  assert.match(drawer, /useBlockers\(/);
  assert.doesNotMatch(drawer, /getBlockers\(/);
  assert.match(src("TaskManager.jsx"), /onOpenTask=\{\(id\) => \{ setFocusId\(id\); setDrawerId\(id\); \}\}/);
  assert.match(css, /\.tm-notes-area\s*\{[^}]*min-height:\s*84px/);
});

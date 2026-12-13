import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createTrailingCoalescer,
  isCoalescibleTextEdit,
  textEditSignature,
} from "../src/features/canvas/textEditCoalescing.js";

function fakeClock() {
  let time = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => time,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { fn, at: time + ms }); return id; },
    clearTimer: (id) => { timers.delete(id); },
    advance(ms) {
      const target = time + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        time = due[1].at;
        timers.delete(due[0]);
        due[1].fn();
      }
      time = target;
    },
    pendingTimers: () => timers.size,
  };
}

function make(opts = {}) {
  const clock = fakeClock();
  const calls = [];
  const coalescer = createTrailingCoalescer((...args) => calls.push(args), { idleMs: 150, maxWaitMs: 500, ...clock, ...opts });
  return { clock, calls, coalescer };
}

test("a burst of keystrokes runs once, with the latest arguments, after the idle delay", () => {
  const { clock, calls, coalescer } = make();
  for (let i = 1; i <= 5; i += 1) { coalescer.schedule(`scene-${i}`); clock.advance(40); }
  assert.equal(calls.length, 0, "nothing runs while typing continues");
  clock.advance(150);
  assert.deepEqual(calls, [["scene-5"]]);
  assert.equal(coalescer.hasPending(), false);
});

test("continuous typing still runs at least every maxWait", () => {
  const { clock, calls, coalescer } = make();
  for (let i = 0; i < 40; i += 1) { coalescer.schedule(i); clock.advance(50); } // 2000 ms of non-stop typing
  assert.ok(calls.length >= 3, `expected periodic runs, got ${calls.length}`);
  assert.ok(calls.length <= 5, `expected far fewer runs than the 40 keystrokes, got ${calls.length}`);
  const gaps = calls.map(([i], index) => (index === 0 ? i * 50 : (i - calls[index - 1][0]) * 50));
  assert.ok(gaps.every((gap) => gap <= 600), `runs must not be starved: ${gaps}`);
});

test("flush runs the pending call immediately and only once", () => {
  const { clock, calls, coalescer } = make();
  coalescer.schedule("a");
  coalescer.schedule("b");
  assert.equal(coalescer.flush(), true);
  assert.deepEqual(calls, [["b"]]);
  assert.equal(coalescer.flush(), false);
  clock.advance(1000);
  assert.equal(calls.length, 1, "the cleared timer must not fire again");
});

test("cancel drops the pending call", () => {
  const { clock, calls, coalescer } = make();
  coalescer.schedule("a");
  coalescer.cancel();
  clock.advance(1000);
  assert.deepEqual(calls, []);
  assert.equal(clock.pendingTimers(), 0);
});

test("a new burst after a run starts a fresh maxWait window", () => {
  const { clock, calls, coalescer } = make();
  coalescer.schedule("a");
  clock.advance(150);
  assert.equal(calls.length, 1);
  clock.advance(10_000);
  coalescer.schedule("b");
  clock.advance(149);
  assert.equal(calls.length, 1);
  clock.advance(1);
  assert.equal(calls.length, 2);
});

const editing = (overrides = {}) => ({
  editingTextElement: { id: "t1", type: "text" },
  currentItemFontFamily: 5,
  currentItemFontSize: 20,
  currentItemTextAlign: "left",
  activeTool: { type: "text" },
  openPopup: null,
  ...overrides,
});

test("typing inside an open editor is coalescible; the first and last changes of an edit are not", () => {
  const first = editing();
  assert.equal(isCoalescibleTextEdit(null, first), false, "first change of the session runs immediately");
  assert.equal(isCoalescibleTextEdit(textEditSignature({ activeTool: { type: "text" } }), first), false, "entering the editor runs immediately");
  assert.equal(isCoalescibleTextEdit(textEditSignature(first), editing()), true, "a keystroke in the same editor is coalescible");
  assert.equal(isCoalescibleTextEdit(textEditSignature(first), { ...editing(), editingTextElement: null }), false, "leaving the editor runs immediately");
});

test("style, popup, menu and tool changes during an edit are never deferred", () => {
  const base = textEditSignature(editing());
  assert.equal(isCoalescibleTextEdit(base, editing({ currentItemFontFamily: 6 })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ currentItemFontSize: 28 })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ currentItemTextAlign: "center" })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ openPopup: "fontFamily" })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ openMenu: "canvas" })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ activeTool: { type: "selection" } })), false);
  assert.equal(isCoalescibleTextEdit(base, editing({ editingTextElement: { id: "t2", type: "text" } })), false, "switching to another text box");
});

test("App and SketchiziCanvas defer only plain typing and keep the safety guards", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  const canvas = readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8");
  assert.match(app, /isCoalescibleTextEdit\(lastTextEditSignatureRef\.current, appState\)/);
  assert.match(app, /typing && !collaborationRemoteUpdateRef\.current/, "collaborator updates must never be deferred");
  assert.match(app, /if \(tabId !== activeCanvasIdRef\.current\) return;/, "a deferred run must not leak into another tab");
  assert.match(app, /pagehide/);
  assert.match(canvas, /isCoalescibleTextEdit\(lastTextEditSignatureRef\.current, appState\)/);
  assert.match(canvas, /handleChange\?\.\(elements, appState, files\);/, "the App handler is still called for every change");
});

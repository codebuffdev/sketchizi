import assert from "node:assert/strict";
import test from "node:test";
import { attachBeforeDraw } from "../src/features/canvas/beforeDraw.js";

function fakeWindow() {
  const listeners = [], frames = new Map();
  let id = 0;
  return {
    listeners,
    addEventListener: (type, run, capture = false) => listeners.push({ type, run, capture }),
    removeEventListener: (type, run, capture = false) => { const at = listeners.findIndex((item) => item.type === type && item.run === run && item.capture === capture); if (at >= 0) listeners.splice(at, 1); },
    requestAnimationFrame: (run) => { id += 1; frames.set(id, run); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    fire: (type, event = {}) => [...listeners].filter((item) => item.type === type).sort((a, b) => b.capture - a.capture).forEach((item) => item.run(event)),
    frame: () => { const due = [...frames.values()]; frames.clear(); due.forEach((run) => run()); return due.length; },
  };
}
const canvas = {}, root = { contains: (node) => node === canvas };
const down = { button: 0, target: canvas };

test("works once per frame while dragging, after a handler that Excalidraw adds during pointerdown", () => {
  const win = fakeWindow(), order = [];
  const detach = attachBeforeDraw(root, () => order.push("ours"), win);
  // Excalidraw's own listener appears during pointerdown, before the event reaches the window.
  win.addEventListener("pointermove", () => { if (!win.waiting) win.waiting = win.requestAnimationFrame(() => { win.waiting = 0; order.push("excalidraw"); }); });
  win.fire("pointerdown", down);
  win.fire("pointermove"); win.fire("pointermove"); win.fire("pointermove");
  win.frame();
  assert.deepEqual(order, ["excalidraw", "ours"]);
  win.fire("pointermove");
  win.frame();
  assert.deepEqual(order, ["excalidraw", "ours", "excalidraw", "ours"]);
  detach();
});

test("does nothing on hover, after letting go, for other buttons or outside the canvas", () => {
  const win = fakeWindow();
  let runs = 0;
  const detach = attachBeforeDraw(root, () => { runs += 1; }, win);
  win.fire("pointermove"); win.frame();
  win.fire("pointerdown", { button: 2, target: canvas }); win.fire("pointermove"); win.frame();
  win.fire("pointerdown", { button: 0, target: {} }); win.fire("pointermove"); win.frame();
  win.fire("pointerdown", down); win.fire("pointermove"); win.fire("pointerup"); win.frame();
  win.fire("pointermove"); win.frame();
  assert.equal(runs, 0);
  detach();
  assert.equal(win.listeners.length, 0);
});

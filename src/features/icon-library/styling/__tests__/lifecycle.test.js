import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DRAG_THRESHOLD_PX, appearanceSession, classifyGesture, createAppearanceSession, isDirectSingleClick, pointInRect, shouldPanelBeOpen, shouldShowEditTrigger,
} from "../iconAppearanceLifecycle.js";
import { ICON_COLOR_SWATCHES } from "../iconStylePresets.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

test("pointer gesture: movement must exceed 5px to count as a drag", () => {
  assert.equal(DRAG_THRESHOLD_PX, 5);
  assert.equal(classifyGesture({ x: 10, y: 10 }, { x: 10, y: 10 }), "click");
  assert.equal(classifyGesture({ x: 0, y: 0 }, { x: 3, y: 4 }), "click", "exactly 5px is still a click");
  assert.equal(classifyGesture({ x: 0, y: 0 }, { x: 4, y: 4 }), "drag", "5.66px is a drag");
  assert.equal(classifyGesture({ x: 0, y: 0 }, { x: 0, y: 6 }), "drag");
});

test("direct single click: plain click that started on the icon, never additive / marquee / drag", () => {
  const ok = { gesture: "click", additive: false, downInsideIcon: true, singleSelected: true };
  assert.equal(isDirectSingleClick(ok), true);
  assert.equal(isDirectSingleClick({ ...ok, additive: true }), false, "Shift/Meta/Ctrl click");
  assert.equal(isDirectSingleClick({ ...ok, downInsideIcon: false }), false, "marquee started on empty canvas");
  assert.equal(isDirectSingleClick({ ...ok, gesture: "drag" }), false);
  assert.equal(isDirectSingleClick({ ...ok, singleSelected: false }), false, "group / multi selection");
  assert.equal(pointInRect({ x: 5, y: 5 }, { left: 0, top: 0, width: 10, height: 10 }), true);
  assert.equal(pointInRect({ x: 11, y: 5 }, { left: 0, top: 0, width: 10, height: 10 }), false);
});

test("inspector is open exactly while the lone Essential icon is unlocked", () => {
  assert.equal(shouldPanelBeOpen({ singleId: "a", unlocked: true }), true);
  assert.equal(shouldPanelBeOpen({ singleId: "a", unlocked: false }), false, "locked icons never auto-open on select / drag / group");
  assert.equal(shouldPanelBeOpen({ singleId: null, unlocked: true }), false);
});

test("Pencil shows for any single selected Essential icon whose inspector is closed and that is not being dragged", () => {
  const base = { singleId: "a", unlocked: false, dragging: false };
  assert.equal(shouldShowEditTrigger(base), true);
  assert.equal(shouldShowEditTrigger({ singleId: "a" }), true, "derived from selection state only, no transient click flag");
  assert.equal(shouldShowEditTrigger({ ...base, unlocked: true }), false, "hidden while the inspector is open");
  assert.equal(shouldShowEditTrigger({ ...base, dragging: true }), false);
  assert.equal(shouldShowEditTrigger({ ...base, singleId: null }), false, "multi-selection / excluded categories have no single Essential id");
});

test("appearance session: unlock on insert, Done locks, notifies subscribers, never persists", () => {
  const session = createAppearanceSession();
  let calls = 0;
  const off = session.subscribe(() => { calls += 1; });
  assert.equal(session.isUnlocked("icon-1"), false, "unknown / reloaded / pasted icons are locked");
  session.unlock("icon-1"); session.unlock("icon-1");
  assert.equal(session.isUnlocked("icon-1"), true);
  assert.equal(calls, 1, "repeat unlock does not re-notify");
  const v = session.getVersion();
  session.lock("icon-1");
  assert.equal(session.isUnlocked("icon-1"), false);
  assert.ok(session.getVersion() > v);
  off(); session.unlock("icon-2");
  assert.equal(calls, 2, "unsubscribed listeners are not called");
  assert.equal(typeof appearanceSession.unlock, "function");
});

test("spec palette, Mono label and Done pill", () => {
  assert.deepEqual([...ICON_COLOR_SWATCHES], ["#e5e5e5", "#94a3b8", "#10b981", "#0d9488", "#38bdf8", "#f59e0b", "#f87171", "#2dd4bf"]);
  const css = read("styles/icon-appearance.css");
  assert.match(css, /\.ia-done \{[^}]*rgba\(16, 185, 129, \.35\)/);
  assert.match(css, /\.ia-edit-trigger \{[^}]*border-radius: 50%/);
});

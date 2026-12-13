import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  HOVER_OPEN_DELAY_MS, buildTabPreview, computePreviewPosition, createHoverIntent, describePreviewStatus, workspaceNameFromDbUri,
} from "../src/features/workspace/tabHoverPreview.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Fake clock so the 90ms intent delay is deterministic.
function fakeClock() {
  let now = 0; let next = 1; const timers = new Map();
  return {
    schedule: (fn, ms) => { const id = next++; timers.set(id, { at: now + ms, fn }); return id; },
    cancel: (id) => timers.delete(id),
    tick(ms) {
      now += ms;
      for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); }
    },
  };
}
const harness = () => {
  const clock = fakeClock(); const log = [];
  const intent = createHoverIntent({ ...clock, onShow: (id, o) => log.push(["show", id, o.instant]), onHide: () => log.push(["hide"]) });
  return { clock, log, intent };
};

test("the card opens only after the 90ms hover delay", () => {
  assert.equal(HOVER_OPEN_DELAY_MS, 90);
  const { clock, log, intent } = harness();
  intent.enter("b");
  clock.tick(89); assert.deepEqual(log, []);
  clock.tick(1); assert.deepEqual(log, [["show", "b", false]]);
});

test("sweeping the cursor across tabs without pausing never opens a card", () => {
  const { clock, log, intent } = harness();
  intent.enter("a"); clock.tick(40); intent.leave();
  intent.enter("b"); clock.tick(40); intent.leave();
  intent.enter("c"); clock.tick(40); intent.leave();
  clock.tick(500);
  assert.deepEqual(log, []);
});

test("moving directly from one open tab to another switches instantly, without hiding", () => {
  const { clock, log, intent } = harness();
  intent.enter("a"); clock.tick(90); log.length = 0;
  intent.leave(); clock.tick(20); // crossing the gap between pills
  intent.enter("b");
  assert.deepEqual(log, [["show", "b", true]]);
  clock.tick(500);
  assert.deepEqual(log, [["show", "b", true]]); // the pending close was cancelled
});

test("leaving hides after the short grace period; dismiss hides at once", () => {
  const { clock, log, intent } = harness();
  intent.enter("a"); clock.tick(90); log.length = 0;
  intent.leave(); clock.tick(59); assert.deepEqual(log, []);
  clock.tick(1); assert.deepEqual(log, [["hide"]]);
  log.length = 0;
  intent.enter("a"); clock.tick(90); log.length = 0;
  intent.dismiss(); assert.deepEqual(log, [["hide"]]);
  intent.dismiss(); assert.deepEqual(log, [["hide"]]); // idempotent
});

test("the active tab never gets a preview", () => {
  const tab = { id: "t1", name: "1. Low Level Design" };
  assert.equal(buildTabPreview({ tab, activeId: "t1" }), null);
  assert.equal(buildTabPreview({ tab: null, activeId: "t1" }), null);
  assert.ok(buildTabPreview({ tab, activeId: "t2" }));
});

test("preview carries the full, untruncated name and the workspace", () => {
  const name = "1. System Architecture for the Payments Platform";
  const preview = buildTabPreview({ tab: { id: "t", name }, activeId: "x", workspaceName: "sketchizi-developmentway", storageLabel: "Postgres" });
  assert.equal(preview.name, name);
  assert.equal(preview.workspace, "sketchizi-developmentway");
  assert.equal(buildTabPreview({ tab: { id: "t", name }, activeId: "x" }).workspace, "Local workspace");
});

test("status: saved cloud tab is emerald 'Saved · Postgres'; unsaved states are amber; errors red", () => {
  const cloud = (syncStatus) => ({ sourceType: "cloud", syncStatus });
  assert.deepEqual(describePreviewStatus(cloud("synced"), "Postgres"), { tone: "saved", label: "Saved · Postgres" });
  assert.deepEqual(describePreviewStatus(cloud("dirty"), "Postgres"), { tone: "pending", label: "Unsaved · Postgres" });
  assert.equal(describePreviewStatus(cloud("error"), "Postgres").tone, "error");
  assert.equal(describePreviewStatus({ sourceType: "local", fileBacked: false }).tone, "pending");
  assert.deepEqual(describePreviewStatus({ sourceType: "local", fileBacked: true, isDirty: false }), { tone: "saved", label: "Saved · File" });
});

test("tab status comes from the tab's own sync meta, with todo tabs showing none", () => {
  const cloudTab = { id: "c", name: "Cloud", syncMeta: { sourceType: "cloud", syncStatus: "synced" } };
  assert.equal(buildTabPreview({ tab: cloudTab, activeId: "x", storageLabel: "Postgres" }).status.label, "Saved · Postgres");
  assert.equal(buildTabPreview({ tab: { id: "t", name: "Todo", isTodoTab: true }, activeId: "x" }).status, null);
});

test("card is centred under the pill and clamped to the viewport edges", () => {
  const anchor = { left: 400, right: 480, bottom: 40 };
  assert.deepEqual(computePreviewPosition(anchor, 200, 1200), { left: 340, top: 46, width: 200 });
  assert.equal(computePreviewPosition({ left: 2, right: 60, bottom: 40 }, 240, 1200).left, 8);
  assert.equal(computePreviewPosition({ left: 1150, right: 1195, bottom: 40 }, 240, 1200).left, 1200 - 240 - 8);
  assert.equal(computePreviewPosition(anchor, 5000, 400).width, 384); // never wider than the viewport
});

test("workspace name is the database name only, never credentials", () => {
  assert.equal(workspaceNameFromDbUri("postgres://user:secret@localhost:5432/sketchizi-developmentway?sslmode=disable"), "sketchizi-developmentway");
  assert.equal(workspaceNameFromDbUri("not a uri"), "");
  assert.equal(workspaceNameFromDbUri(""), "");
});

test("CanvasTabs wires hover to inactive tabs only and drops the native tooltip that would double the card", () => {
  const tabs = read("src/components/app/CanvasTabs.jsx");
  assert.match(tabs, /onMouseEnter=\{[^}]*activeId !== tab\.id/);
  assert.match(tabs, /title=\{activeId === tab\.id \? tab\.name : undefined\}/);
  assert.match(tabs, /role="tooltip"/);
  assert.match(tabs, /createPortal\([\s\S]*?document\.body/);
});

test("CSS: pill lift, spec colours, card tokens and the 140ms spring", () => {
  const css = read("src/styles/canvas-tab-hover-preview.css");
  assert.match(css, /not\(\.is-active\):hover \{[^}]*transform: translateY\(-2px\)/);
  for (const c of ["#161a21", "#1e242e", "#262c38", "#384152", "#14181f", "#2a313d", "#34d399"]) assert.ok(css.includes(c), c);
  assert.match(css, /transition: opacity 140ms cubic-bezier\(0\.16, 1, 0\.3, 1\), transform 140ms cubic-bezier\(0\.16, 1, 0\.3, 1\)/);
  assert.match(css, /translateY\(4px\) scale\(0\.95\)/);
  assert.match(css, /font-size: 13px;[\s\S]*?font-weight: 600/);
  assert.ok(!/margin|width:\s*\d+px;[^}]*:hover/.test(css.slice(css.indexOf(":hover {"), css.indexOf("/* 2."))), "hover must not change layout");
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  applyActivity, buildTimeline, createSceneObserver, formatPillLabel, formatPillTooltip, mergeHistory,
} from "../src/features/canvas/chapterActivity.js";

const T = (s) => new Date(s).getTime();
const now = T("2026-11-29T12:00:00");

test("pill: created vs edited, relative and dated", () => {
  const created = "2026-10-14T09:00:00";
  assert.equal(formatPillLabel(created, created, now), "Created Oct 14");
  assert.equal(formatPillLabel("2026-11-29T11:59:50", "2026-11-29T11:59:50", now), "Created just now");
  assert.equal(formatPillLabel("2026-11-29T09:00:00", "2026-11-29T09:00:30", now), "Created 3h ago");
  assert.equal(formatPillLabel(created, "2026-11-29T11:57:00", now), "Edited 3m ago");
  assert.equal(formatPillLabel(created, "2026-11-29T10:00:00", now), "Edited 2h ago");
  assert.equal(formatPillLabel(created, "2026-11-18T10:00:00", now), "Edited Nov 18");
  assert.equal(formatPillLabel(created, "2025-11-18T10:00:00", now), "Edited Nov 18, 2025");
  assert.match(formatPillTooltip(created, "2026-11-18T10:00:00"), /^Created: Oct 14, 2026, .* · Last edited: Nov 18, 2026, /);
});

test("edits within 30 minutes aggregate into one session", () => {
  let h = applyActivity([], { chapterId: "c", now: T("2026-11-29T10:15:00"), delta: 2 });
  h = applyActivity(h, { chapterId: "c", now: T("2026-11-29T10:30:00"), delta: 4 });
  h = applyActivity(h, { chapterId: "c", now: T("2026-11-29T10:41:00"), delta: 0 });
  assert.equal(h.length, 1);
  assert.equal(h[0].elementDelta, 6);
  assert.equal(h[0].durationMinutes, 26);
  assert.equal(h[0].summary, "Added 6 elements");
  h = applyActivity(h, { chapterId: "c", now: T("2026-11-29T12:00:00"), delta: -2 });
  assert.equal(h.length, 2);
  assert.equal(h[1].summary, "Removed 2 elements");
});

test("viewing does not overwrite an edit session's summary or delta", () => {
  let h = applyActivity([], { chapterId: "c", now: T("2026-11-29T10:00:00"), delta: 3 });
  h = applyActivity(h, { chapterId: "c", now: T("2026-11-29T10:10:00"), viewedOnly: true });
  assert.equal(h[0].summary, "Added 3 elements");
  assert.equal(h[0].elementDelta, 3);
});

test("merge by id keeps older devices' history and pins creation", () => {
  const created = { id: "created", startedAt: "2026-10-14T03:00:00Z", endedAt: "2026-10-14T03:00:00Z", summary: 'Created chapter "A"' };
  const a = { id: "a", startedAt: "2026-11-12T04:00:00Z", endedAt: "2026-11-12T04:20:00Z", elementDelta: 4, summary: "x" };
  const merged = mergeHistory([created, a], [{ ...a, endedAt: "2026-11-12T04:41:00Z", elementDelta: 6 }, { id: "b", startedAt: "2026-11-29T04:00:00Z", endedAt: "2026-11-29T04:05:00Z" }]);
  assert.deepEqual(merged.map((e) => e.id), ["created", "a", "b"]);
  assert.equal(merged[1].elementDelta, 6);
});

test("timeline groups by day with the creation entry last", () => {
  let h = applyActivity([], { chapterId: "c", now: T("2026-11-12T10:00:00"), delta: 1 });
  h = applyActivity(h, { chapterId: "c", now: now - 3600000, delta: 2 });
  const groups = buildTimeline({ createdAt: "2026-10-14T09:00:00", history: h }, { title: "01-LLD", now });
  assert.deepEqual(groups.map((g) => g.label), ["Today · Nov 29, 2026", "Nov 12, 2026", "Oct 14, 2026"]);
  assert.equal(groups[2].entries[0].summary, 'Created chapter "01-LLD"');
});

test("observer ignores loads/tab switches and reports real edits", () => {
  const o = createSceneObserver({ settleMs: 1000 });
  const el = (id, version, isDeleted = false) => ({ id, version, isDeleted });
  assert.equal(o.observe("c", [el("a", 1)], 0), null);                 // baseline
  assert.equal(o.observe("c", [el("a", 1), el("b", 1)], 500), null);   // scene load inside settle window
  assert.equal(o.observe("c", [el("a", 1), el("b", 1)], 5000), null);  // nothing changed (selection/zoom)
  assert.deepEqual(o.observe("c", [el("a", 1), el("b", 1), el("c", 1)], 6000), { delta: 1 });
  assert.deepEqual(o.observe("c", [el("a", 2), el("b", 1), el("c", 1)], 7000), { delta: 0 });
  assert.deepEqual(o.observe("c", [el("a", 3, true), el("b", 1), el("c", 1)], 8000), { delta: -1 });
  assert.equal(o.observe("other", [el("z", 1)], 9000), null);          // tab switch rebaselines
});

test("pill switches to Edited immediately after the first edit, even within a minute of creation", async () => {
  const { isUnedited } = await import("../src/features/canvas/chapterActivity.js");
  const history = applyActivity([], { chapterId: "c", now: T("2026-11-29T11:59:50"), delta: 1 });
  assert.equal(history[0].summary, "Added 1 element");
  assert.equal(isUnedited("2026-11-29T11:59:40", "2026-11-29T11:59:50", history), false);
  assert.equal(formatPillLabel("2026-11-29T11:59:40", "2026-11-29T11:59:50", now, history), "Edited just now");
  assert.equal(formatPillLabel("2026-11-29T11:59:40", "2026-11-29T11:59:40", now, []), "Created just now");
});

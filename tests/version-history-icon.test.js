import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_SNAPSHOTS, buildRestoreElements, formatSnapshotAge, trimSnapshots, versionSnapshotStore,
} from "../src/features/canvas/versionSnapshots.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const jsx = read("../src/components/app/CanvasStartDate.jsx");
const css = read("../src/components/app/CanvasStartDate.css");
const panel = read("../src/components/app/VersionHistoryPanel.jsx");
const el = (id, extra = {}) => ({ id, version: 1, isDeleted: false, ...extra });
const T = (s) => new Date(s).getTime();

test("tab variant renders an icon button with an active dot and no text pill or chevron", () => {
  assert.match(jsx, /className="canvas-version-btn"/);
  assert.match(jsx, /width="15" height="15"[^>]*strokeWidth="1\.75"/);
  assert.match(jsx, /canvas-version-dot/);
  assert.doesNotMatch(jsx, /canvas-start-date-tab-chevron/);
  assert.doesNotMatch(jsx, /canvas-start-date--tab/);
});

test("icon button geometry and palette follow the tab icon spec", () => {
  assert.match(css, /\.canvas-version-btn\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px;[^}]*border-radius:\s*6px/s);
  assert.match(css, /\.canvas-version-dot\s*\{[^}]*top:\s*4px;[^}]*right:\s*4px;[^}]*width:\s*6px;[^}]*height:\s*6px;[^}]*background:\s*var\(--accent-primary\);[^}]*0 0 0 2px #fff/s);
  assert.match(css, /\.app\.theme-dark \.canvas-version-dot\s*\{[^}]*#0f172a/);
  assert.match(css, /\.canvas-version-btn\s*\{[^}]*color:\s*#64748b/s);
  assert.match(css, /\.canvas-version-btn:hover[^{]*\{\s*color:\s*#1e293b/);
  assert.match(css, /\.app\.theme-dark \.canvas-version-btn\s*\{\s*color:\s*#94a3b8/);
});

test("tooltip waits 150ms, reads '<edited> · Version History' and is not shown while the popover is open", () => {
  assert.match(jsx, /TOOLTIP_DELAY_MS = 150/);
  assert.match(jsx, /\{pillLabel\} · Version History/);
  assert.match(jsx, /tooltipPos && !open/);
});

test("clicking the icon never reaches the tab's select / drag handlers", () => {
  assert.match(jsx, /onPointerDown=\{\(event\) => event\.stopPropagation\(\)\}/);
  assert.match(jsx, /onDragStart=\{\(event\) => \{ event\.preventDefault\(\); event\.stopPropagation\(\); \}\}/);
  assert.match(jsx, /event\.stopPropagation\(\);\s*togglePopover\(\)/);
  assert.match(jsx, /draggable=\{false\}/);
});

test("popover is one unified 310px accordion: Activity open, Version Control and Start Date collapsed", () => {
  assert.match(css, /canvas-start-date-popover--tab\s*\{[^}]*width:\s*min\(310px[^}]*max-height:\s*min\(440px[^}]*overflow-x:\s*hidden;[^}]*overflow-y:\s*auto/s);
  assert.match(jsx, /useState\(true\);\s*\n\s*const \[calendarOpen/);
  assert.match(jsx, /const \[versionsOpen, setVersionsOpen\] = useState\(false\)/);
  assert.match(jsx, /const \[calendarOpen, setCalendarOpen\] = useState\(false\)/);
  const order = ["activity-toggle", "<VersionControlSection", "date-toggle"].map((n) => jsx.indexOf(n));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], "activity, then version control, then start date");
  assert.doesNotMatch(jsx + panel, /Activity &amp; start date|← Version History|vh-back|setPanel/);
});

test("closes on outside pointerdown and Escape; opening clears the dot", () => {
  assert.match(jsx, /addEventListener\("pointerdown", closeOutside, true\)/);
  assert.match(jsx, /event\.key !== "Escape"/);
  assert.match(jsx, /if \(inTab && open\) versionSnapshotStore\.markViewed/);
  assert.match(jsx, /hasUnviewed && !open/);
});

test("Version Control header: Save snapshot stops propagation; Current version has an Active pill; empty state text", () => {
  assert.match(panel, /Version Control/);
  assert.match(panel, /event\.stopPropagation\(\);\s*if \(!canAct\) return;/);
  assert.match(panel, />Save snapshot</);
  assert.match(panel, />Restore</);
  assert.match(panel, /aria-current="true"/);
  assert.match(panel, /<span className="vh-active">Active<\/span>/);
  assert.match(panel, /No snapshots yet\. Save one to create a restore point\./);
  assert.match(panel, /"Before restore"/);
  assert.match(css, /\.vh-row\s*\{[^}]*justify-content:\s*space-between;[^}]*gap:\s*8px/s);
  assert.match(css, /\.vh-active\s*\{[^}]*flex:\s*0 0 auto/);
});

test("formatSnapshotAge: Just now / Nm / Nh / Nd / short date", () => {
  const now = T("2026-11-30T12:00:00");
  assert.equal(formatSnapshotAge(now - 20_000, now), "Just now");
  assert.equal(formatSnapshotAge(now - 5 * 60_000, now), "5m ago");
  assert.equal(formatSnapshotAge(now - 2 * 3_600_000, now), "2h ago");
  assert.equal(formatSnapshotAge(now - 9 * 3_600_000, now), "9h ago");
  assert.equal(formatSnapshotAge(now - 3 * 86_400_000, now), "3d ago");
  assert.equal(formatSnapshotAge(T("2026-10-01T12:00:00"), now), "Oct 1");
});

test("store: add / list newest-first / remove, deleted elements are not captured", () => {
  const key = "vh-store-1";
  versionSnapshotStore.reset(key);
  const a = versionSnapshotStore.add(key, { elements: [el("a"), el("gone", { isDeleted: true })], now: T("2026-11-30T09:00:00") });
  const b = versionSnapshotStore.add(key, { elements: [el("a"), el("b")], now: T("2026-11-30T10:00:00") });
  assert.deepEqual(versionSnapshotStore.list(key).map((s) => s.id), [b.id, a.id]);
  assert.equal(a.elementCount, 1);
  versionSnapshotStore.remove(key, a.id);
  assert.deepEqual(versionSnapshotStore.list(key).map((s) => s.id), [b.id]);
  assert.equal(versionSnapshotStore.add(key, { elements: "nope" }), null);
});

test("store: snapshot count is capped and the byte budget never evicts the newest", () => {
  const many = Array.from({ length: MAX_SNAPSHOTS + 5 }, (_, i) => ({ id: String(i), elements: [el("x")] }));
  assert.equal(trimSnapshots(many).length, MAX_SNAPSHOTS);
  const big = [{ id: "new", elements: [{ pad: "x".repeat(300) }] }, { id: "old", elements: [{ pad: "x".repeat(300) }] }];
  assert.deepEqual(trimSnapshots(big, { maxBytes: 100 }).map((s) => s.id), ["new"]);
});

test("dot logic: no dot until something changes after the history was last viewed", () => {
  const key = "vh-dot-1";
  versionSnapshotStore.reset(key);
  assert.equal(versionSnapshotStore.hasUnviewed(key, "2026-11-30T10:00:00Z"), false); // never initialised
  versionSnapshotStore.markViewed(key, T("2026-11-30T10:00:00Z"));
  assert.equal(versionSnapshotStore.hasUnviewed(key, "2026-11-30T09:00:00Z"), false);
  assert.equal(versionSnapshotStore.hasUnviewed(key, "2026-11-30T11:00:00Z"), true);
  versionSnapshotStore.markViewed(key, T("2026-11-30T11:30:00Z"));
  assert.equal(versionSnapshotStore.hasUnviewed(key, "2026-11-30T11:00:00Z"), false);
});

test("buildRestoreElements restores snapshot content, tombstones extras and bumps versions", () => {
  const snap = [el("a", { version: 2, x: 1 }), el("b", { version: 1 })];
  const current = [el("a", { version: 5, x: 99 }), el("c", { version: 3 }), el("d", { version: 1, isDeleted: true })];
  const out = buildRestoreElements(snap, current, { now: 1000, rand: () => 0.5 });
  const byId = Object.fromEntries(out.map((e) => [e.id, e]));
  assert.equal(byId.a.x, 1);
  assert.equal(byId.a.version, 6);            // above the live version, so it wins reconciliation
  assert.equal(byId.b.isDeleted, false);
  assert.equal(byId.c.isDeleted, true);
  assert.equal(byId.c.version, 4);
  assert.equal(byId.d.version, 1);            // already-deleted elements are untouched
  assert.equal(out.length, 4);
});

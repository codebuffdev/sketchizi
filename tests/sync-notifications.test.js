/**
 * Notification behaviour + layout contract of the sync layer.
 *  - what is shown / hidden for each sync phase, "All changes saved" coalescing, no notification spam,
 *  - the rendered failure notice (name, message, Retry, Details, dismiss),
 *  - the layer never overlaps the Zen / Map / Todo dock (checked against the dock's real CSS),
 *  - the editor-facing runtime calls (failure report, ack signal, manual retry).
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import {
  deriveSyncSurface, entryPhase, shouldShowSaved, describeNotice, STALLED_AFTER_MS, SAVED_MIN_GAP_MS, SAVED_VISIBLE_MS, SAVED_QUIET_MS,
} from "../src/features/offline/syncNotices.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const entry = (over = {}) => ({ key: "k1", kind: "save", name: "Session 1: What a Production LLM System Looks Like", status: "pending", attempts: 0, lastError: "", failingSince: 0, ...over });

/* ---- phases ---------------------------------------------------------------------------------------- */
test("the five states the UI must tell apart are distinct", () => {
  const now = 1_000_000;
  assert.equal(entryPhase(entry({ status: "pending" }), { now, runningKey: "k1" }), "syncing");
  assert.equal(entryPhase(entry({ status: "pending", lastError: "x", attempts: 1, failingSince: now - 5_000 }), { now }), "retrying");
  assert.equal(entryPhase(entry({ status: "paused" }), { now }), "auth");
  assert.equal(entryPhase(entry({ status: "failed", lastError: "no" }), { now }), "failed");
  assert.equal(entryPhase(entry({ status: "pending" }), { now, online: false }), "offline");
  assert.equal(entryPhase(entry({ status: "pending" }), { now }), "queued");
});

test("syncing, queued, retrying and offline never produce a notification or a badge", () => {
  const now = 1_000_000;
  const entries = [entry({ key: "a" }), entry({ key: "b", lastError: "x", attempts: 2, failingSince: now - 1_000 })];
  for (const options of [{ online: true }, { online: false }, { online: true, runningKey: "a" }]) {
    const view = deriveSyncSurface({ entries, now, ...options });
    assert.equal(view.visible.length, 0);
    assert.equal(view.hidden.length, 0);
  }
});

test("only decisions interrupt: failed, auth, blocked and stalled", () => {
  const now = 1_000_000;
  const entries = [
    entry({ key: "f", status: "failed", lastError: "Too large" }), entry({ key: "p", status: "paused" }),
    entry({ key: "b", status: "blocked", lastError: "wrong storage" }),
    entry({ key: "s", lastError: "x", attempts: 9, failingSince: now - STALLED_AFTER_MS - 1 }),
  ];
  assert.deepEqual(deriveSyncSurface({ entries, now }).visible.map((n) => n.phase).sort(), ["auth", "blocked", "failed", "stalled"]);
});

test("the open file's failure is not said twice, and other files keep their notice", () => {
  const entries = [entry({ key: "a", diagramId: "d1", status: "failed" }), entry({ key: "b", diagramId: "d2", status: "failed" })];
  assert.deepEqual(deriveSyncSurface({ entries, toldFor: "d1" }).visible.map((n) => n.key), ["b"]);
  assert.equal(deriveSyncSurface({ entries }).visible.length, 2);
});

test("a failure notice names the document, explains the failure and promises the work is kept", () => {
  const notice = describeNotice(entry({ status: "failed", lastError: "The diagram is too large to save." }), { now: 1 });
  assert.match(notice.name, /Session 1/);
  assert.equal(notice.message, "The diagram is too large to save.");
  assert.equal(notice.detail.status, "failed");
});

/* ---- "All changes saved" --------------------------------------------------------------------------- */
test("13. the saved confirmation is only shown when nothing is still queued", () => {
  assert.equal(shouldShowSaved({ queued: 1, now: 100_000, lastShownAt: 0 }), false);
  assert.equal(shouldShowSaved({ queued: 0, now: 100_000, lastShownAt: 0 }), true);
});

test("12. rapid saves do not spam: at most one confirmation per gap, unless a reported problem just resolved", () => {
  let shown = 0; let lastShownAt = 0;
  for (let t = 0; t < 120_000; t += 1_000) {                 // a save finishes every second for two minutes
    if (shouldShowSaved({ queued: 0, now: t + 100_000, lastShownAt })) { shown += 1; lastShownAt = t + 100_000; }
  }
  assert.ok(shown <= Math.ceil(120_000 / SAVED_MIN_GAP_MS), `shown ${shown} times`);
  assert.ok(shown >= 1);
  assert.equal(shouldShowSaved({ queued: 0, now: 5, lastShownAt: 1, recovered: true }), true, "recovery is always confirmed");
});

test("13b. the confirmation is brief, debounced, and auto-dismissing (CSS + component)", () => {
  assert.ok(SAVED_VISIBLE_MS <= 3_000 && SAVED_QUIET_MS >= 1_000);
  const css = read("src/styles/offline-sync.css");
  assert.match(css, /\.sk-sync-saved[^}]*pointer-events: none !important/, "cannot be clicked, cannot block the canvas");
  const component = read("src/features/offline/OfflineStatusLayer.jsx");
  assert.match(component, /setTimeout\(\(\) => setSaved\(false\), SAVED_VISIBLE_MS\)/);
  assert.ok(!/Syncing \$\{|Syncing…|Waiting to sync|Retry now/.test(component), "no permanent syncing/waiting copy remains");
});

/* ---- rendering ------------------------------------------------------------------------------------- */
async function loadLayerModule() {
  const outDir = path.join(root, "node_modules", ".cache", "sync-notice-test");
  fs.mkdirSync(outDir, { recursive: true });
  const outfile = path.join(outDir, "layer.mjs");
  await build({
    entryPoints: [path.join(root, "src/features/offline/OfflineStatusLayer.jsx")], outfile, bundle: true, format: "esm", platform: "node",
    jsx: "automatic", external: ["react", "react-dom", "react/jsx-runtime"], loader: { ".css": "empty" }, logLevel: "silent",
    define: { "import.meta.env": "{}" },
  });
  return import(`${pathToFileURL(outfile).href}?t=${Date.now()}`);
}

test("the failure notice renders name, message, Retry, Details and a dismiss control; Retry is disabled while running", async () => {
  const { SyncNotices } = await loadLayerModule();
  const notice = describeNotice(entry({ status: "failed", lastError: "The diagram is too large to save." }), { now: 1 });
  const html = renderToStaticMarkup(React.createElement(SyncNotices, { notices: [notice], hiddenCount: 0, onRetry() {}, onDismiss() {}, onToggleDetails() {}, onReopen() {} }));
  assert.match(html, /Couldn&#x27;t save/);
  assert.match(html, /Session 1: What a Production LLM System Looks Like/);
  assert.match(html, /too large to save/);
  assert.match(html, />Retry</);
  assert.match(html, />Details</);
  assert.match(html, /aria-label="Dismiss\. Your changes stay saved on this device"/);
  const busy = renderToStaticMarkup(React.createElement(SyncNotices, { notices: [notice], hiddenCount: 0, retryState: { k1: { busy: true } }, onRetry() {}, onDismiss() {}, onToggleDetails() {}, onReopen() {} }));
  assert.match(busy, /disabled=""[^>]*>Retrying…/);
  const withDetails = renderToStaticMarkup(React.createElement(SyncNotices, { notices: [notice], hiddenCount: 0, detailsOpen: { k1: true }, onRetry() {}, onDismiss() {}, onToggleDetails() {}, onReopen() {} }));
  assert.match(withDetails, /Last error/);
  assert.match(withDetails, /Kept on this device/);
});

test("a dismissed failure collapses to a tiny status chip; nothing renders when there is nothing to say", async () => {
  const { SyncNotices } = await loadLayerModule();
  const chip = renderToStaticMarkup(React.createElement(SyncNotices, { notices: [], hiddenCount: 2, onRetry() {}, onDismiss() {}, onToggleDetails() {}, onReopen() {} }));
  assert.match(chip, /data-testid="sync-chip"/);
  assert.match(chip, /2 changes not saved yet/);
  const empty = renderToStaticMarkup(React.createElement(SyncNotices, { notices: [], hiddenCount: 0, onRetry() {}, onDismiss() {}, onToggleDetails() {}, onReopen() {} }));
  assert.equal(empty, "", "invisible during normal usage");
});

test("5b. the Close handler is UI-only: it cannot reach the outbox", () => {
  const component = read("src/features/offline/OfflineStatusLayer.jsx");
  const dismiss = component.match(/const dismiss = useCallback\(([\s\S]*?)\);\n/)[1];
  assert.ok(!/outbox|discard|clearScope|getOfflineLayer/.test(dismiss));
  assert.ok(!/outbox\.discard|clearScope/.test(component), "the notification layer has no way to delete queued work");
});

test("describeRetryOutcome explains why a retry did not finish, without losing data", async () => {
  const { describeRetryOutcome } = await loadLayerModule();
  assert.match(describeRetryOutcome({ ok: true, summary: { retry: 1 } }), /safe and will be retried/);
  assert.match(describeRetryOutcome({ ok: true, summary: { skipped: "busy-in-other-tab" } }), /another sketchizi tab/i);
  assert.match(describeRetryOutcome({ ok: true, summary: {} }, { online: false }), /offline/i);
  assert.equal(describeRetryOutcome({ ok: true, summary: { done: 1 } }), "");
});

/* ---- layout: never on top of Zen / Map / Todo ---------------------------------------------------- */
const ruleBody = (css, selector) => {
  const escaped = selector.replace(/[.[\]()*+?^$|\\]/g, "\\$&");
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  return match ? match[1] : "";
};
const px = (css, prop) => Number((new RegExp(`${prop}:\\s*(?:calc\\()?(\\d+)px`).exec(css) || [])[1]);

test("14. the sync layer sits above the HUD dock footprint and below its z-index", () => {
  const sync = read("src/styles/offline-sync.css");
  const layer = ruleBody(sync, ".sk-offline-layer");
  assert.ok(layer, "layer rule exists");
  // Measured from the dock's own CSS, so the contract follows the dock if it ever moves.
  const dock = ruleBody(read("src/styles/map-dock.css"), ".app .sk-hud-dock");
  const dockBottomEdge = px(dock, "bottom");
  const dockZ = Number((/z-index:\s*(\d+)/.exec(dock) || [])[1]);
  // Tallest thing sharing the bottom edge: the Zen/Map/Todo pills (40px circles, map-dock.css) and the options bar (its tallest controls, padding, border).
  const pillHeight = Number((/Globe left of Focus \((\d+)px circles\)/.exec(read("src/styles/map-dock.css")) || [])[1]);
  const options = read("src/styles/drawing-dock.css");
  const controls = [...options.matchAll(/--do-h: (\d+)px/g)].map((match) => Number(match[1]));
  const padding = Number((/\.sk-opt-bar \{[^}]*padding: (\d+)px/.exec(options) || [])[1]);
  assert.ok(controls.length && padding > 0, "the options bar's size was read from its CSS");
  const centreDock = Math.max(...controls) + 2 * padding + 2;
  assert.match(read("src/styles/drawing-dock.css"), /\.sk-offline-layer[^{]*\{ --sk-sync-clearance: calc\(var\(--dd-rows\) \+ 56px\); \}/, "on phones the notices rise with the buttons");
  const dockTallest = Math.max(pillHeight, centreDock);
  assert.equal(pillHeight, 40, "pill height read from its CSS");
  assert.ok(dockBottomEdge > 0 && dockZ > 0, "dock geometry was read from its CSS");
  const clearance = px(layer, "--sk-sync-clearance");
  assert.ok(clearance >= dockBottomEdge + dockTallest, `clearance ${clearance}px must clear ${dockBottomEdge + dockTallest}px`);
  assert.match(layer, /bottom:\s*calc\(var\(--sk-sync-clearance\)\s*\+\s*var\(--safe-bottom/);
  assert.match(layer, /right:\s*calc\(20px \+ var\(--safe-right/);
  assert.ok(Number((/z-index:\s*(\d+)/.exec(layer) || [])[1]) < dockZ, "dock and its Map popover always render above notices");
  assert.match(layer, /pointer-events:\s*none/, "the container never blocks the canvas");
});

test("14b. the dock rule the layer was measured against is unchanged (right/bottom 20px, z-index 80)", () => {
  const dock = ruleBody(read("src/styles/map-dock.css"), ".app .sk-hud-dock");
  assert.match(dock, /position:\s*fixed/);
  assert.equal(px(dock, "right"), 20);
  assert.equal(px(dock, "bottom"), 20);
  assert.match(dock, /z-index:\s*80/);
});

test("14c. the sync layer is its own root and never touches the dock, Zen, Map or Todo selectors", () => {
  const sync = read("src/styles/offline-sync.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/sk-hud-dock|sk-zen|sk-map|todo|task-/i.test(sync), "no rule targets the workspace controls");
  assert.match(read("src/main.jsx"), /offlineHost\.id = "offline-status-root"[\s\S]*document\.body\.appendChild\(offlineHost\)/);
  for (const file of ["src/components/app/ZenHud.jsx"]) assert.ok(!/OfflineStatusLayer|sk-offline|sk-sync/.test(read(file)), `${file} is untouched by sync UI`);
  assert.ok(!/sk-offline|sk-sync/.test(read("src/styles/map-dock.css") + read("src/styles/zen-exit-collision.css") + read("src/styles/compact-hud.css")));
});

test("15. responsive: viewport-bounded, safe-area aware, tighter on phones, reduced-motion respected", () => {
  const css = read("src/styles/offline-sync.css");
  assert.match(css, /max-width:\s*calc\(100vw - 16px/);
  assert.match(css, /\.sk-sync-notice\s*\{[^}]*width:\s*min\(340px, 100%\)/);
  assert.match(css, /@media \(max-width: 640px\)[\s\S]*right:\s*calc\(8px \+ var\(--safe-right/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /overflow: hidden; text-overflow: ellipsis; white-space: nowrap/, "long document names are truncated, not wrapped over controls");
});

/* ---- editor-facing runtime ------------------------------------------------------------------------ */
test("runtime: failures are recorded against the queued entry, acks signal 'saved', retryNow never throws", async () => {
  const events = [];
  const store = new Map();
  globalThis.window = Object.assign(new EventTarget(), {
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    dispatchEvent: EventTarget.prototype.dispatchEvent,
  });
  globalThis.CustomEvent ??= class extends Event { constructor(type, init) { super(type); this.detail = init?.detail; } };
  window.addEventListener("sketchizi:sync-saved", (e) => events.push(e.detail));
  store.set("sketchizi.offline.identity.v1", "user-1");
  const { getOfflineLayer, __resetOfflineLayerForTests } = await import("../src/features/offline/runtime.js");
  __resetOfflineLayerForTests();
  const layer = getOfflineLayer();
  const document = { elements: [{ id: "a", version: 1, versionNonce: 1 }], files: {} };

  const queued = await layer.recordPendingSave({ diagramId: "d1", projectId: "p", name: "Session 1", format: "excalidraw", baseRevision: 1, document });
  assert.ok(queued, "the edit is durable before the request leaves");
  assert.equal(await layer.reportSaveFailure(queued, Object.assign(new Error("Network down"), { code: "workspace_timeout" })), "retry");
  assert.equal((await layer.outbox.get(queued.key)).status, "pending");
  assert.equal(await layer.reportSaveFailure(queued, Object.assign(new Error("Too large"), { status: 413 })), "failed");
  assert.equal((await layer.outbox.get(queued.key)).status, "failed");
  assert.equal(await layer.reportSaveFailure(queued, Object.assign(new Error("mismatch"), { status: 423, code: "storage_target_mismatch" })), "blocked");
  assert.equal((await layer.outbox.get(queued.key)).status, "blocked");
  assert.equal(await layer.reportSaveFailure(queued, Object.assign(new Error("expired"), { status: 401 })), "auth");
  assert.equal((await layer.outbox.get(queued.key)).status, "paused");
  assert.ok((await layer.outbox.get(queued.key)).document, "no failure report ever deletes the document");

  assert.equal(events.length, 0, "no 'saved' signal before the server confirmed anything");
  const fresh = await layer.recordPendingSave({ diagramId: "d1", projectId: "p", name: "Session 1", format: "excalidraw", baseRevision: 1, document });
  await layer.acknowledgeSave(fresh, { revision: 2, document });
  assert.equal(events.length, 1, "exactly one saved signal, after the ack removed the entry");
  assert.equal(await layer.outbox.get(fresh.key), undefined);

  const second = await layer.recordPendingSave({ diagramId: "d1", projectId: "p", name: "Session 1", format: "excalidraw", baseRevision: 2, document });
  await layer.recordPendingSave({ diagramId: "d1", projectId: "p", name: "Session 1", format: "excalidraw", baseRevision: 2, document });
  await layer.acknowledgeSave(second, { revision: 3, document });
  assert.equal(events.length, 1, "a newer edit is still queued -> not 'saved' yet");

  const stale = await layer.recordPendingSave({ diagramId: "d9", projectId: "p", name: "Other", format: "excalidraw", baseRevision: 1, document });
  await layer.recordPendingSave({ diagramId: "d9", projectId: "p", name: "Other", format: "excalidraw", baseRevision: 1, document });
  assert.equal(await layer.reportSaveFailure(stale, Object.assign(new Error("old"), { status: 413 })), "superseded");
  assert.equal((await layer.outbox.get(stale.key)).status, "pending", "a stale failure never mislabels a newer edit");

  const result = await layer.retryNow(); // engine is not started in tests: must still resolve, not throw
  assert.equal(result.ok, true);
  delete globalThis.window;
});

test("the editor acknowledges BEFORE best-effort work, and records why a failed request is still queued", () => {
  const source = read("src/hooks/useDocumentPersistence.js");
  const ack = source.indexOf("await offlineLayer.acknowledgeSave(pendingEntry");
  const merge = source.indexOf("chapterActivityStore.mergeServer(session.diagramId, result)");
  assert.ok(ack > 0 && merge > ack, "ack happens first, so a failure afterwards cannot strand a saved document");
  assert.match(source, /reportSaveFailure\(pendingEntry, error\);\s*throw error;\s*\}\)\.catch\(\(error\) => \{\s*if \(!isActiveCloudSession/, "recorded first, UI still guarded by the active-session check");
  assert.match(source, /verdict === "self-echo"\) \{[\s\S]{0,260}acknowledgeSave\(pendingEntry/);
});

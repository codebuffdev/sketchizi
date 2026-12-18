// Regression tests for the canvas performance work: same results, less work.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getFreedrawOutlinePoints } from "@excalidraw/element";
import {
  appendFreeDrawPreviewSample,
  createFreeDrawElementFromSamples,
  createIncrementalSmoother,
  getFreeDrawSmoothingProfile,
  renderFreeDrawPreview,
  smoothFreeDrawPoints,
} from "../src/features/canvas/freeDrawEngine.js";
import { connectorReconcileKey } from "../src/features/canvas/connectorBinding.js";
import { hasNonCanvasMutation } from "../src/features/canvas/canvasMutationChurn.js";
import { prepareTabsForPersistence, sanitizeTabsForPersistence } from "../src/features/workspace/tabSnapshot.js";
import { buildSketchPersistenceRecord } from "../src/persistence.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/* ---------- freehand: incremental smoothing is exact ---------- */

test("incremental smoothing equals smoothFreeDrawPoints value for value at every stroke length", () => {
  for (const passes of [1, 2, 3]) {
    for (const smoothing of [0, 0.4, 0.78, 1]) {
      const raw = Array.from({ length: 120 }, () => ({ x: rand() * 900, y: rand() * 600, pressure: rand() }));
      const smoother = createIncrementalSmoother(smoothing, passes);
      raw.forEach((point, i) => {
        smoother.push(point);
        assert.deepEqual(smoother.points, smoothFreeDrawPoints(raw.slice(0, i + 1), smoothing, passes), `passes=${passes} smoothing=${smoothing} n=${i + 1}`);
      });
    }
  }
});

test("incremental smoothing touches only the last few points per sample (no whole-stroke pass)", () => {
  const smoother = createIncrementalSmoother(0.78, 2);
  for (let i = 0; i < 1000; i++) smoother.push({ x: i, y: Math.sin(i / 7) * 40, pressure: 0.5 });
  const before = smoother.points.slice(0, 997);
  smoother.push({ x: 1000, y: 0, pressure: 0.5 });
  // Points more than `passes` back keep their identity: nothing was recomputed or copied for them.
  smoother.points.slice(0, 997).forEach((point, i) => assert.equal(point, before[i]));
});

/* ---------- freehand: samples are cheap, painting is once per frame ---------- */

function fakeContext() {
  const calls = { clear: [], fill: 0, lineTo: 0 };
  const canvas = { width: 2880, height: 1800 };
  return {
    calls,
    canvas,
    save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() { calls.lineTo += 1; }, fill() { calls.fill += 1; },
    clearRect(...args) { calls.clear.push(args); },
    set globalAlpha(v) {}, set fillStyle(v) {},
  };
}

const sampleAt = (i) => ({ clientX: 200 + i * 3, clientY: 300 + Math.sin(i / 5) * 30, pressure: 0.5, pointerType: "mouse" });

test("appending samples does no outline or painting work; one render paints all of them", () => {
  const session = { pointerType: "mouse", simulatePressure: true, previewPoints: [] };
  const rect = { left: 0, top: 0 };
  for (let i = 0; i < 40; i++) assert.equal(appendFreeDrawPreviewSample(session, sampleAt(i), rect), true);
  assert.equal(appendFreeDrawPreviewSample(session, sampleAt(39), rect), false, "duplicate sample is skipped");
  assert.equal(session.previewPoints.length, 40);
  assert.deepEqual(session.previewSmoother.points, smoothFreeDrawPoints(session.previewPoints, getFreeDrawSmoothingProfile("mouse").smoothing));

  const ctx = fakeContext();
  renderFreeDrawPreview(ctx, session, { zoom: { value: 1 } });
  assert.equal(ctx.calls.fill, 1, "one fill for the whole stroke");
  assert.deepEqual(ctx.calls.clear[0], [0, 0, 2880, 1800], "first paint clears the canvas");
  renderFreeDrawPreview(ctx, session, { zoom: { value: 1 } });
  const [x, y, w, h] = ctx.calls.clear[1];
  assert.ok(w < 400 && h < 200 && x > 150 && y > 200, "later paints clear only what the stroke covered, not the viewport");
});

test("the canvas paints the preview once per animation frame, not once per pointer sample", () => {
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  const append = canvas.slice(canvas.indexOf("const appendSamples"), canvas.indexOf("const stopNativeEvent"));
  assert.match(append, /appendFreeDrawPreviewSample\(activeSession, sample, PREVIEW_RECT\)/);
  assert.doesNotMatch(append, /renderFreeDrawPreview|drawFreeDrawPreviewSample/);
  assert.match(append, /if \(changed\) schedulePreviewRender\(\)/);
  // First samples of a frame paint at once (latency); later ones in that frame merge into one paint next frame.
  assert.match(canvas, /if \(renderFrame\) \{\s*previewDirty = true;[^\n]*\n\s*return;\s*\}\s*renderPreviewNow\(\);\s*renderFrame = requestAnimationFrame/);
  // Pointer-up paints the last samples before committing; the preview layer is hidden when idle.
  assert.match(canvas, /appendSamples\(completed, event\);\s*\/\/[^\n]*\n\s*renderPreviewNow\(\);/);
  assert.match(canvas, /display: "none",/);
  assert.match(canvas, /showPreview\(true\)/);
  assert.match(canvas, /showPreview\(false\)/);
});

/* ---------- freehand: preview and committed stroke match ---------- */

test("the live preview outline matches the committed element's outline (mouse and pen)", () => {
  for (const pointerType of ["mouse", "pen"]) {
    const samples = Array.from({ length: 160 }, (_, i) => ({
      clientX: 300 + i * 2.5 + Math.sin(i / 6) * 12,
      clientY: 250 + Math.cos(i / 9) * 60,
      pressure: pointerType === "pen" ? 0.3 + 0.4 * Math.abs(Math.sin(i / 10)) : 0.5,
      timeStamp: i * 8,
      pointerType,
    }));
    const appState = {
      zoom: { value: 1 }, scrollX: 0, scrollY: 0, offsetLeft: 0, offsetTop: 0,
      currentItemStrokeWidthKey: "medium", currentItemStrokeVariability: "variable", currentItemStrokeColor: "#1e1e1e",
      currentItemOpacity: 100,
    };
    const session = { pointerType, simulatePressure: samples[0].pressure === 0.5, previewPoints: [] };
    for (const sample of samples) appendFreeDrawPreviewSample(session, sample, { left: 0, top: 0 });
    const preview = session.previewSmoother.points;
    const previewOutline = getFreedrawOutlinePoints({
      type: "freedraw", strokeWidth: createFreeDrawElementFromSamples(samples, appState).strokeWidth,
      simulatePressure: session.simulatePressure,
      points: preview.map((p) => [p.x, p.y]), pressures: session.simulatePressure ? [] : preview.map((p) => p.pressure),
      strokeOptions: { variability: "variable", streamline: getFreeDrawSmoothingProfile(pointerType).streamline },
    });
    const element = createFreeDrawElementFromSamples(samples, appState);
    const committedOutline = getFreedrawOutlinePoints(element).map(([x, y]) => [x + element.x, y + element.y]);
    assert.equal(previewOutline.length, committedOutline.length, `${pointerType}: same outline vertex count`);
    let worst = 0;
    previewOutline.forEach(([x, y], i) => { worst = Math.max(worst, Math.hypot(x - committedOutline[i][0], y - committedOutline[i][1])); });
    assert.ok(worst < 1e-6, `${pointerType}: preview and committed outlines differ by ${worst}px`);
  }
});

/* ---------- Smart Connect: skip unchanged scenes only ---------- */

test("the connector reconcile key changes with any element change and ignores appState-only changes", () => {
  const elements = [{ id: "a", version: 3 }, { id: "b", version: 7 }, { id: "c", version: 1, isDeleted: true }];
  const key = connectorReconcileKey(elements, [null, "x"], ["a"]);
  assert.equal(connectorReconcileKey(elements, [null, "x"], ["a"]), key, "same input, same key (pan / zoom)");
  assert.notEqual(connectorReconcileKey([{ ...elements[0], version: 4 }, ...elements.slice(1)], [null, "x"], ["a"]), key, "in-place edit bumps a version");
  assert.notEqual(connectorReconcileKey(elements.slice(0, 2), [null, "x"], ["a"]), key, "element removed");
  assert.notEqual(connectorReconcileKey(elements, ["y"], ["a"]), key, "active connector changed");
  assert.notEqual(connectorReconcileKey(elements, [null, "x"], ["a", "b"]), key, "selection changed");
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.match(canvas, /reconcileKey === lastReconcileKeyRef\.current/);
});

/* ---------- document-wide observers skip canvas churn ---------- */

test("menu cleanup and popover clamping ignore canvas churn but still see menus", () => {
  const svgNode = { nodeType: 1, namespaceURI: "http://www.w3.org/2000/svg", closest: () => null };
  const canvasWrapperChild = { nodeType: 1, namespaceURI: "http://www.w3.org/1999/xhtml", closest: (sel) => (sel === ".excalidraw__canvas-wrapper" ? {} : null) };
  const menu = { nodeType: 1, namespaceURI: "http://www.w3.org/1999/xhtml", closest: () => null };
  const textInSvg = { nodeType: 3, parentElement: svgNode };
  assert.equal(hasNonCanvasMutation([{ target: svgNode }, { target: canvasWrapperChild }, { target: textInSvg }]), false);
  assert.equal(hasNonCanvasMutation([{ target: svgNode }, { target: menu }]), true);
  assert.equal(hasNonCanvasMutation([]), false);
  assert.match(read("src/features/navigation/useNativeSketchiziMenu.js"), /if \(hasNonCanvasMutation\(records\)\) scheduleCleanup\(\)/);
  assert.match(read("src/features/device/responsiveShell.js"), /if \(hasNonCanvasMutation\(records\)\) scheduleClamp\(\)/);
});

/* ---------- autosave: one copy per write ---------- */

test("tab saves sanitize without deep-copying; the degrade path still produces cloneable tabs", () => {
  const elements = [{ id: "e" }];
  const tabs = [{ id: "t", name: "T", todoItems: [{ id: 1 }], snapshot: { elements, appState: { scrollX: 3, openMenu: "x", collaborators: new Map() } } }];
  const fast = sanitizeTabsForPersistence(tabs);
  assert.equal(fast[0].snapshot.elements, elements, "elements are not copied before IndexedDB copies them");
  assert.deepEqual(fast[0].snapshot.appState, { scrollX: 3 });
  assert.equal(tabs[0].snapshot.appState.openMenu, "x", "the live tab is not mutated");
  const withFunction = [{ ...tabs[0], snapshot: { ...tabs[0].snapshot, bad: () => {} } }];
  assert.doesNotThrow(() => structuredClone(prepareTabsForPersistence(withFunction)));
  const persistence = read("src/persistence.js");
  const saveTabs = persistence.slice(persistence.indexOf("export async function saveCanvasTabs"), persistence.indexOf("export function saveEmergencyBackup"));
  assert.doesNotMatch(saveTabs, /structuredClone/, "the autosave path makes no copy of its own");
});

test("the sketch record skips its own copy only when IndexedDB copies it in the same step", () => {
  const elements = [{ id: "e", points: [[0, 0]] }];
  const shared = buildSketchPersistenceRecord({ elements }, { clone: false });
  assert.equal(shared.elements, elements);
  const copied = buildSketchPersistenceRecord({ elements });
  assert.notEqual(copied.elements, elements, "default behaviour still snapshots");
  assert.deepEqual(copied.elements, elements);
  assert.match(read("src/persistence.js"), /buildSketchPersistenceRecord\(\{ elements, appState, files, metadata, extensions, format \}, \{ clone: false \}\);\s*\n\s*\n\s*let transaction;/);
});

/* ---------- overlays ---------- */

test("the minimap radar reuses its element layer while only the camera moves", () => {
  const radar = read("src/components/app/CanvasMapRadar.jsx");
  assert.match(radar, /if \(L\.contentFor !== L\.elements\)/);
  // The layer is drawn in scene space and only placed for the current transform: a pan / zoom that changes the radar
  // transform reuses it, and while elements keep changing it is rebuilt at most every LAYER_REBUILD_MS.
  assert.match(radar, /const mustRebuild = !cache\.canvas \|\| cache\.key !== styleKey \|\| scaleDrift > 0\.2 \|\| !cache\.world;/);
  assert.match(radar, /if \(!mustRebuild && contentChanged && now - cache\.builtAt < LAYER_REBUILD_MS\)/);
  assert.match(radar, /const origin = worldToRadar\(tf, cache\.world\.minX, cache\.world\.minY\);/);
});

test("the grid fill layer does nothing on frames with nothing to paint or clear", () => {
  const layer = read("src/components/app/GridFillLayer.jsx");
  assert.match(layer, /if \(!hasGridFill && !paintedRef\.current\) return;/);
  assert.match(layer, /if \(styleRef\.current\[name\] === value\) return;/);
});

test("starting a stroke gives the canvas keyboard focus (undo works right after a first stroke)", () => {
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.match(canvas, /const container = target\.closest\("\.excalidraw-container"\);\s*if \(container && !container\.contains\(document\.activeElement\)\) container\.focus\?\.\(\{ preventScroll: true \}\);/);
});

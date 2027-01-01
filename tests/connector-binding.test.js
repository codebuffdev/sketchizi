import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  anchorFromBinding, applyReconcile, createConnectorMemory, getBindingChanges, getConnectionPorts, makeBinding,
  normalizeBounds, projectOntoBorder, readConnectorBindings, recomputeBoundConnector, reconcileConnectors,
  remapConnectorBindingIds, resolveConnectorEnd, resolveConnectorEnds, resolveSmartBinding,
} from "../src/features/canvas/connectorBinding.js";

const box = (id, x, y, w, h, extra = {}) => ({ id, type: "rectangle", x, y, width: w, height: h, angle: 0, backgroundColor: "transparent", ...extra });
const conn = (type, id, a, b, extra = {}) => ({
  id, type, x: a.x, y: a.y, width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y), angle: 0,
  points: [[0, 0], [b.x - a.x, b.y - a.y]], ...extra,
});
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

const A = box("A", 0, 0, 200, 100);
const B = box("B", 500, 40, 160, 220); // different height

test("bounds are normalised for right-to-left / bottom-to-top shapes", () => {
  const flipped = box("F", 300, 200, -200, -100);
  assert.deepEqual(normalizeBounds(flipped), { minX: 100, minY: 100, maxX: 300, maxY: 200, width: 200, height: 100, cx: 200, cy: 150 });
  assert.equal(normalizeBounds(box("Z", 0, 0, 0, 50)), null);
  const snap = resolveSmartBinding({ x: 200, y: 150 }, [flipped]); // inside, unfilled -> needs the border
  assert.equal(snap, null);
  const edge = resolveSmartBinding({ x: 302, y: 150 }, [flipped]);
  assert.equal(edge.side, "right");
  near(edge.x, 300); near(edge.y, 150);
});

test("snap reach scales inversely with zoom: 14 screen px outside the border", () => {
  for (const zoom of [0.5, 1, 2]) {
    const reach = 14 / zoom;
    assert.ok(resolveSmartBinding({ x: 200 + reach - 0.5, y: 50 }, [A], { zoom }), `inside reach @${zoom}`);
    assert.equal(resolveSmartBinding({ x: 200 + reach + 1, y: 50 }, [A], { zoom }), null, `outside reach @${zoom}`);
  }
});

test("port magnet is 16 screen px: snaps onto the exact midpoint, else projects onto the border", () => {
  for (const zoom of [0.5, 1, 2]) {
    const m = 16 / zoom;
    const snapped = resolveSmartBinding({ x: 200 + 2 / zoom, y: 50 + m - 1 }, [A], { zoom });
    assert.equal(snapped.portSnapped, true);
    assert.deepEqual([snapped.x, snapped.y, snapped.side], [200, 50, "right"]);
    const free = resolveSmartBinding({ x: 200 + 2 / zoom, y: 50 + m + 8 / zoom }, [A], { zoom });
    assert.equal(free.portSnapped, false);
    near(free.x, 200); near(free.y, 50 + m + 8 / zoom); // projected straight onto the right border
  }
});

test("zero gap: anchors lie exactly on the border for rect, rounded rect, diamond and ellipse", () => {
  const shapes = [
    A,
    box("R", 0, 0, 200, 100, { roundness: { type: 3 } }),
    { ...box("D", 0, 0, 200, 100), type: "diamond" },
    { ...box("E", 0, 0, 200, 100), type: "ellipse" },
  ];
  for (const shape of shapes) {
    for (const pt of [{ x: 230, y: 20 }, { x: -20, y: 90 }, { x: 100, y: -10 }, { x: 110, y: 120 }, { x: 5, y: 5 }]) {
      const snap = resolveSmartBinding(pt, [shape], { zoom: 0.25 }); // huge reach: always binds
      assert.ok(snap, `${shape.id} @${JSON.stringify(pt)}`);
      near(Math.abs(projectOntoBorder(shape, snap.point).signed), 0, 1e-5);
    }
  }
});

test("ellipse projection hits the true perimeter", () => {
  const e = { ...box("E", -100, -50, 200, 100), type: "ellipse" };
  const p = projectOntoBorder(e, { x: 0, y: 80 });
  near(p.x, 0, 1e-6); near(p.y, 50, 1e-6); near(p.signed, 30, 1e-6);
});

test("rotated shapes bind on the rotated border", () => {
  const r = box("Rot", 0, 0, 200, 100, { angle: Math.PI / 2 }); // centre (100,50): occupies x 50..150, y -50..150
  const snap = resolveSmartBinding({ x: 152, y: 50 }, [r]);
  assert.equal(snap.shapeId, "Rot");
  near(snap.x, 150, 1e-6); near(snap.y, 50, 1e-6);
});

test("Alt / Cmd bypass disables magnetic binding", () => {
  assert.equal(resolveSmartBinding({ x: 201, y: 50 }, [A], { bypass: true }), null);
});

test("unfilled containers only bind at the border; filled shapes bind from inside; frames are border-only", () => {
  const container = box("C", 0, 0, 600, 400);
  const inner = box("I", 100, 100, 100, 60, { backgroundColor: "#fff" });
  assert.equal(resolveSmartBinding({ x: 450, y: 300 }, [container]), null);
  assert.equal(resolveSmartBinding({ x: 150, y: 130 }, [container, inner]).shapeId, "I");
  const frame = { ...box("Fr", 0, 0, 600, 400), type: "frame" };
  assert.equal(resolveSmartBinding({ x: 300, y: 200 }, [frame]), null);
  assert.equal(resolveSmartBinding({ x: 603, y: 200 }, [frame]).shapeId, "Fr");
});

test("code blocks, tables and text boxes are connectable at their border", () => {
  for (const key of ["codeBlock", "sketchiziTable", "markdownBox"]) {
    const block = { ...box("K", 0, 0, 300, 120), type: "image", customData: { [key]: {} } };
    const snap = resolveSmartBinding({ x: 302, y: 60 }, [block]);
    assert.deepEqual([snap.shapeId, snap.side, snap.spot], ["K", "right", undefined], key);
  }
});

test("line and arrow share one pipeline: identical binding and recompute result", () => {
  const snapA = resolveSmartBinding({ x: 203, y: 30 }, [A, B]);
  const snapB = resolveSmartBinding({ x: 497, y: 120 }, [A, B]);
  const line = conn("line", "L", { x: 203, y: 30 }, { x: 497, y: 120 });
  const arrow = conn("arrow", "W", { x: 203, y: 30 }, { x: 497, y: 120 });
  const bind = (c) => {
    let cur = c;
    for (const [which, snap] of [["start", snapA], ["end", snapB]]) cur = { ...cur, ...getBindingChanges(cur, which, snap, [A, B]).patch };
    return cur;
  };
  const L = bind(line); const W = bind(arrow);
  assert.deepEqual(L.startBinding, W.startBinding);
  assert.equal(L.startBinding.gap, 0);
  assert.deepEqual(L.customData.connectorBinding.end, W.endBinding);
  const byId = new Map([A, B].map((s) => [s.id, s]));
  const moved = new Map([[A.id, { ...A, x: 40, y: 200, width: 260, height: 40 }], [B.id, B]]);
  assert.deepEqual(recomputeBoundConnector(L, moved).points, recomputeBoundConnector(W, moved).points);
  assert.ok(recomputeBoundConnector(L, byId));
});

test("binding metadata is structured: side + normalizedOffset, stored for lines in customData too", () => {
  const snap = resolveSmartBinding({ x: 200, y: 50 }, [A]);
  const b = makeBinding(snap);
  assert.deepEqual([b.elementId, b.side, b.normalizedOffset, b.gap], ["A", "right", { x: 1, y: 0.5 }, 0]);
  const stripped = { ...conn("line", "L", { x: 0, y: 0 }, { x: 1, y: 1 }), customData: { connectorBinding: { end: b } } };
  assert.equal(readConnectorBindings(stripped).end.side, "right"); // survives restore stripping top-level fields
});

test("reconcile: resizing / moving a box drags every bound line and arrow with it, flush on the border", () => {
  const memory = createConnectorMemory();
  const snapB = resolveSmartBinding({ x: 497, y: 120 }, [A, B]);
  const snapA = resolveSmartBinding({ x: 203, y: 30 }, [A, B]);
  const make = (type, id) => {
    let c = conn(type, id, { x: 203, y: 30 }, { x: 497, y: 120 });
    for (const [which, snap] of [["start", snapA], ["end", snapB]]) c = { ...c, ...getBindingChanges(c, which, snap, [A, B]).patch };
    return c;
  };
  let scene = [A, B, make("line", "L"), make("arrow", "W")];
  reconcileConnectors(scene, { memory });                       // first pass records memory
  scene = scene.map((el) => (el.id === "B" ? { ...el, x: 700, y: 300, height: 300 } : el)); // move + resize B
  const result = reconcileConnectors(scene, { memory });
  scene = applyReconcile(scene, result);
  for (const id of ["L", "W"]) {
    const c = scene.find((el) => el.id === id);
    const end = { x: c.x + c.points.at(-1)[0], y: c.y + c.points.at(-1)[1] };
    const shape = scene.find((el) => el.id === "B");
    near(projectOntoBorder(shape, end).signed, 0, 1e-6);          // zero gap
    const expected = anchorFromBinding(shape, readConnectorBindings(c).end);
    near(end.x, expected.x, 1e-6); near(end.y, expected.y, 1e-6);
  }
  assert.equal(reconcileConnectors(scene, { memory }).patches.size, 0); // idempotent: no loop
});

test("reconcile: undo restoring the old shape geometry re-glues the connectors", () => {
  const memory = createConnectorMemory();
  const snap = resolveSmartBinding({ x: 203, y: 30 }, [A]);
  let L = conn("line", "L", { x: 203, y: 30 }, { x: 400, y: 30 });
  L = { ...L, ...getBindingChanges(L, "start", snap, [A]).patch };
  let scene = [A, L];
  reconcileConnectors(scene, { memory });
  scene = applyReconcile(scene.map((e) => (e.id === "A" ? { ...e, x: 50 } : e)), reconcileConnectors(scene.map((e) => (e.id === "A" ? { ...e, x: 50 } : e)), { memory }));
  const undone = scene.map((e) => (e.id === "A" ? { ...A } : e));
  scene = applyReconcile(undone, reconcileConnectors(undone, { memory }));
  const line = scene.find((e) => e.id === "L");
  near(line.x, 200, 1e-6);
});

test("reconcile: dragging a bound endpoint away (shape unchanged) unbinds that end only", () => {
  const memory = createConnectorMemory();
  const s = resolveSmartBinding({ x: 203, y: 30 }, [A, B]);
  const e = resolveSmartBinding({ x: 497, y: 120 }, [A, B]);
  let L = conn("line", "L", s.point, e.point); // flush on both borders
  L = { ...L, ...getBindingChanges(L, "start", s, [A, B]).patch };
  L = { ...L, ...getBindingChanges(L, "end", e, [A, B]).patch };
  let scene = [A, B, L];
  reconcileConnectors(scene, { memory });
  const edited = { ...L, points: [[0, 0], [250, 20]], x: L.x, y: L.y }; // end dragged into empty space
  scene = [A, B, edited];
  // A user can only drag an endpoint of a SELECTED connector; that is what marks the move as an edit.
  const result = reconcileConnectors(scene, { memory, selectedIds: ["L"] });
  const patch = result.patches.get("L");
  assert.equal(patch.endBinding, null);
  assert.ok(!("startBinding" in patch)); // start untouched
});

test("reconcile: duplicate remaps a cloned line onto the cloned shape", () => {
  const memory = createConnectorMemory();
  const snap = resolveSmartBinding({ x: 203, y: 30 }, [A]);
  let L = conn("line", "L", snap.point, { x: 400, y: 30 });
  L = { ...L, ...getBindingChanges(L, "start", snap, [A]).patch };
  reconcileConnectors([A, L], { memory });
  const A2 = { ...A, id: "A2", x: A.x + 10, y: A.y + 300 };
  const L2 = { ...L, id: "L2", x: L.x + 10, y: L.y + 300 };       // clone keeps the OLD binding ids
  const scene = [A, L, A2, L2];
  const result = reconcileConnectors(scene, { memory });
  const patch = result.patches.get("L2");
  assert.equal(patch?.startBinding?.elementId, "A2");
  assert.equal(patch.customData.connectorBinding.start.elementId, "A2");
  assert.ok(!result.patches.has("L"));
});

test("reconcile: native Excalidraw bindings with a floating gap are adopted and pulled flush", () => {
  const memory = createConnectorMemory();
  let W = conn("arrow", "W", { x: 208, y: 50 }, { x: 400, y: 50 }); // 8px floating gap
  W = { ...W, startBinding: { elementId: "A", focus: 0, gap: 8 } };
  const scene = [{ ...A, boundElements: [{ id: "W", type: "arrow" }] }, W];
  reconcileConnectors(scene, { memory });
  const result = reconcileConnectors(scene, { memory });
  const patch = result.patches.get("W");
  assert.equal(patch.startBinding.gap, 0);
  assert.equal(patch.startBinding.side, "right");
  near(patch.x, 200, 1e-6);
});

test("remapConnectorBindingIds rewrites top-level and mirrored bindings", () => {
  const el = { startBinding: { elementId: "A" }, customData: { connectorBinding: { start: { elementId: "A" }, end: { elementId: "B" } } } };
  remapConnectorBindingIds(el, new Map([["A", "A9"], ["B", "B9"]]));
  assert.equal(el.startBinding.elementId, "A9");
  assert.equal(el.customData.connectorBinding.end.elementId, "B9");
});

test("ports expose four cardinal midpoints", () => {
  assert.deepEqual(getConnectionPorts(A).map((p) => [p.side, p.x, p.y]), [["top", 100, 0], ["right", 200, 50], ["bottom", 100, 100], ["left", 0, 50]]);
});

/* ---------- wiring checks ---------- */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("editor drives line AND arrow through resolveSmartBinding with Alt/Cmd bypass and live feedback", () => {
  const editor = read("src/components/app/ArrowVertexEditor.jsx");
  assert.doesNotMatch(editor, /findPortSnap|target\.type === "arrow"|element\.type === "arrow" && isEnd/);
  assert.match(editor, /event\.altKey \|\| event\.metaKey/);
  assert.match(editor, /sk-arrow-anchor-ring/);
  assert.match(editor, /TargetOutline/);
  const css = read("src/components/app/ArrowVertexEditor.css");
  assert.match(css, /var\(--accent-bright\)/);
  assert.match(css, /var\(--accent-primary\) 25%/);
});

test("canvas reconciles bound connectors inside the scene-change hook with NEVER capture", () => {
  const canvas = read("src/components/app/SketchiziCanvas.jsx");
  assert.match(canvas, /reconcileConnectors\(sceneElements/);
  assert.match(canvas, /getSceneElementsIncludingDeleted\?\.\(\) \|\| elements/); // live scene, never the onChange snapshot
  assert.match(canvas, /const selectedIds = historyStepsRef\.current\?\.isActive\(\) \? \[\]\s*: Object\.keys\(appState\?\.selectedElementIds/);
  assert.match(canvas, /reconcileConnectors\(sceneElements, \{ memory: connectorMemoryRef\.current, activeIds, selectedIds \}\)/);
  // The skip key covers every reconcile input (elements, active and selected ids).
  assert.match(canvas, /connectorReconcileKey\(sceneElements, activeIds, selectedIds\)/);
  assert.match(canvas, /captureUpdate: "NEVER"/);
});

test("no connector creator hardcodes a floating binding gap", () => {
  assert.doesNotMatch(read("src/App.jsx"), /gap: 8/);
  assert.doesNotMatch(read("src/features/design/templates/templateScene.js"), /gap: 1 \}/);
});

/* ======================================================================================================
 * Regression suite: the editor loop (native re-point -> reconcile -> settle) replayed headlessly.
 * See docs/smart-connection-investigation.md for what each group guards against.
 * ==================================================================================================== */
import { createEditor, rect, text, connector, link, getAbsolutePoints as absPoints } from "./helpers/connector-scene-sim.js";
import { isConnectableShape as connectable, remapConnectorBindingIds as remapIds, anchorFromBinding as anchorOf } from "../src/features/canvas/connectorBinding.js";

const RIGHT = { side: "right", normalizedOffset: { x: 1, y: 0.5 } };
const LEFT = { side: "left", normalizedOffset: { x: 0, y: 0.5 } };
const TOP = { side: "top", normalizedOffset: { x: 0.5, y: 0 } };
const BOTTOM = { side: "bottom", normalizedOffset: { x: 0.5, y: 1 } };
const closeTo = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const ends = (el) => { const p = absPoints(el); return { start: p[0], end: p[p.length - 1] }; };
const assertAt = (point, x, y, msg) => assert.ok(closeTo(point.x, x, 1e-3) && closeTo(point.y, y, 1e-3), `${msg || "point"} expected (${x},${y}) got (${point.x},${point.y})`);
const sceneOf = (a, b, arrow) => (arrow.type === "arrow" ? link([a, b], arrow) : [a, b]).concat(arrow);
const bound = (arrow) => ({ start: arrow.startBinding?.elementId ?? null, end: arrow.endBinding?.elementId ?? null });
const listed = (shape) => (shape.boundElements || []).filter((b) => b.type === "arrow").map((b) => b.id).sort();
/** Every bound endpoint of the connector sits exactly on its shape's anchor. */
function assertGlued(ed, id) {
  const c = ed.get(id);
  const e = ends(c);
  for (const [which, pt] of [["start", e.start], ["end", e.end]]) {
    const b = c[`${which}Binding`];
    assert.ok(b, `${id}.${which} must stay bound`);
    const anchor = anchorOf(ed.get(b.elementId), b);
    assert.ok(Math.hypot(anchor.x - pt.x, anchor.y - pt.y) < 1e-3, `${id}.${which} off its anchor by ${Math.hypot(anchor.x - pt.x, anchor.y - pt.y)}`);
  }
}

/* ---------- Rectangle -> Rectangle ---------- */
for (const kind of ["arrow", "line"]) {
  test(`rect->rect ${kind}: moving the source keeps both ends bound and on the border`, () => {
    const A = rect("A", 0, 0); const B = rect("B", 400, 0);
    const ed = createEditor(sceneOf(A, B, connector("c", kind, A, B, RIGHT, LEFT)));
    ed.move("A", 30, 90);
    assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
    assertAt(ends(ed.get("c")).start, 150, 130, "start on A's moved right edge");
    assertAt(ends(ed.get("c")).end, 400, 40, "end untouched on B");
    assertGlued(ed, "c");
  });
  test(`rect->rect ${kind}: moving the target keeps both ends bound (stationary end is not unbound)`, () => {
    const A = rect("A", 0, 0); const B = rect("B", 400, 0);
    const ed = createEditor(sceneOf(A, B, connector("c", kind, A, B, RIGHT, LEFT)));
    ed.move("B", 0, 150);
    assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
    assertAt(ends(ed.get("c")).start, 120, 40, "stationary start stays on A's border, not A's centre");
    assertAt(ends(ed.get("c")).end, 400, 190);
  });
}

test("rect->rect arrow: resizing the source / target recalculates the connection point", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)));
  ed.patch("A", { width: 200, height: 160 }); // drag the bottom-right handle
  assertAt(ends(ed.get("c")).start, 200, 160 / 3, "right side of the resized A, level with B");
  assertAt(ends(ed.get("c")).end, 400, 160 / 3);
  ed.patch("B", { x: 300, y: -40, width: 220, height: 200 }); // drag the top-left handle
  assertAt(ends(ed.get("c")).end, 300, 80 - 20 * (160 / 360), "left side of the resized B, level with A");
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  assertGlued(ed, "c");
});

test("rect->rect arrow: 300 repeated moves never drift or unbind", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)));
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
  for (let i = 0; i < 300; i += 1) {
    ed.move(i % 2 ? "A" : "B", rnd() * 80, rnd() * 80);
    assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" }, `unbound at move ${i}`);
  }
  assertGlued(ed, "c");
});

test("rect->rect arrow: slow sub-pixel drag (zoomed in) keeps following the shape", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)));
  for (let i = 0; i < 200; i += 1) ed.move("A", 0.2, 0.1);
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  assertGlued(ed, "c");
});

test("rect->rect arrow: still glued when Excalidraw does NOT re-point the arrow itself", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)), { native: false });
  ed.move("A", 0, 60); ed.move("B", 20, -40);
  assertGlued(ed, "c");
});

test("rect->rect arrow: moving both shapes and the connector together keeps the binding", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)), { native: false });
  ed.select("A", "B", "c");
  const dx = 55; const dy = 35;
  ed.replace(ed.scene.map((el) => (el.id === "c" ? { ...el, x: el.x + dx, y: el.y + dy, version: el.version + 1 } : { ...el, x: el.x + dx, y: el.y + dy, version: el.version + 1 })));
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  assertGlued(ed, "c");
});

/* ---------- Text targets ---------- */
test("text is a connectable target; text inside a container is not", () => {
  assert.equal(connectable(text("T", 0, 0)), true);
  assert.equal(connectable(text("T2", 0, 0, 100, 25, { containerId: "R" })), false);
  assert.equal(connectable(text("T3", 0, 0, 0, 0)), false); // empty / degenerate box
  assert.equal(connectable(text("T4", 0, 0, 100, 25, { isDeleted: true })), false);
});

test("text binds from inside its box and snaps onto its border / ports", () => {
  const T = text("T", 100, 100, 120, 30);
  const inside = resolveSmartBinding({ x: 160, y: 115 }, [T]);
  assert.equal(inside?.shapeId, "T");
  assertAt(inside, inside.x, inside.y); // on the border (gap 0), not inside the text
  assert.ok(Math.abs(inside.distance) <= 30);
  const port = resolveSmartBinding({ x: 99, y: 116 }, [T]);
  assert.equal(port.side, "left");
  assert.equal(port.portSnapped, true);
  assertAt(port, 100, 115, "left port of the text box");
});

test("rect->text arrow: moving the text or the rectangle keeps both ends bound and on the border", () => {
  const A = rect("A", 0, 0); const T = text("T", 400, 20);
  const ed = createEditor(sceneOf(A, T, connector("c", "arrow", A, T, RIGHT, LEFT)));
  ed.move("T", 0, 150);
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "T" });
  assertAt(ends(ed.get("c")).end, 400, 182.5, "left-middle of the moved text");
  assertAt(ends(ed.get("c")).start, 120, 40, "rectangle end stays on A's border");
  ed.move("A", -50, 20);
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "T" });
  assertGlued(ed, "c");
});

test("text->rect and text->text connectors (arrow and line) follow either element", () => {
  for (const kind of ["arrow", "line"]) {
    const T1 = text("T1", 0, 0, 100, 25); const R = rect("R", 400, 100); const T2 = text("T2", 400, 300, 90, 25);
    const c1 = connector("c1", kind, T1, R, RIGHT, LEFT);
    const c2 = connector("c2", kind, T1, T2, BOTTOM, TOP, { id: "c2" });
    const ed = createEditor((kind === "arrow" ? link(link([T1, R, T2], c1), c2) : [T1, R, T2]).concat(c1, c2));
    ed.move("T1", 20, 70); ed.move("T2", -30, 40); ed.move("R", 10, -20);
    for (const id of ["c1", "c2"]) { assert.ok(ed.get(id).startBinding && ed.get(id).endBinding, `${kind} ${id} unbound`); assertGlued(ed, id); }
  }
});

test("line -> text follows the text (lines have no native re-point)", () => {
  const A = rect("A", 0, 0); const T = text("T", 400, 20);
  const ed = createEditor([A, T, connector("c", "line", A, T, RIGHT, LEFT)]);
  ed.move("T", 0, 100);
  assertGlued(ed, "c");
  assertAt(ends(ed.get("c")).end, 400, 132.5);
});

test("text edits keep the binding: content growth, wrapping, width change and alignment", () => {
  const A = rect("A", 0, 0); const T = text("T", 400, 20, 100, 25);
  const level = (id) => { const e = ends(ed.get(id)); assert.ok(Math.abs(e.start.y - e.end.y) < 1e-3, "nearly level middles are joined by a level line"); return e.end.x; };
  const ed = createEditor(sceneOf(A, T, connector("c", "arrow", A, T, RIGHT, LEFT)));
  ed.patch("T", { width: 220, text: "a much longer label", originalText: "a much longer label" }); // content grows to the right
  assertGlued(ed, "c"); assert.equal(Math.round(level("c")), 400);
  ed.patch("T", { width: 120, height: 75 }); // wrapping: width fixed, three lines
  assertGlued(ed, "c"); assert.equal(Math.round(level("c")), 400);
  ed.patch("T", { x: 380, width: 160, autoResize: false }); // manual width change from the left handle
  assertGlued(ed, "c"); assert.equal(Math.round(level("c")), 380);
  ed.patch("T", { textAlign: "center", x: 360, width: 200 }); // centre alignment shifts the box
  assertGlued(ed, "c"); assert.equal(Math.round(level("c")), 360);
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "T" });
});

test("a native Excalidraw binding to text is adopted and pulled flush onto the text border", () => {
  const A = rect("A", 0, 0); const T = text("T", 400, 20, 100, 25);
  const arrow = { ...connector("c", "arrow", A, T, RIGHT, LEFT), startBinding: { elementId: "A", focus: 0, gap: 5 }, endBinding: { elementId: "T", focus: 0, gap: 5 } };
  const ed = createEditor(link([A, T], arrow).concat({ ...arrow, ...absolutePointsToPatchLocal([{ x: 125, y: 40 }, { x: 395, y: 32.5 }]) }), { native: false });
  const c = ed.get("c");
  assert.ok(c.endBinding.normalizedOffset, "adopted: offset stored");
  assert.ok(Math.abs(ends(c).end.x - 400) < 1e-3, "flush on the text's left edge (gap 0)");
  ed.move("T", 0, 80);
  assertGlued(ed, "c");
});
function absolutePointsToPatchLocal(pts) { const o = pts[0]; const points = pts.map((p) => [p.x - o.x, p.y - o.y]); return { x: o.x, y: o.y, width: Math.max(...points.map((p) => p[0])), height: Math.max(...points.map((p) => Math.abs(p[1]))), points }; }

/* ---------- Connector types ---------- */
test("elbow connectors are left to Excalidraw: no geometry patch, bindings untouched", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 200);
  const elbow = connector("c", "arrow", A, B, RIGHT, LEFT, { elbowed: true });
  const ed = createEditor(link([A, B], elbow).concat(elbow), { native: false });
  const before = ed.get("c");
  ed.move("B", 0, 50);
  const after = ed.get("c");
  assert.equal(after, before, "reconcile must not even touch an elbow connector (identity preserved)");
  assert.deepEqual(after.points, before.points);
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  assert.deepEqual(listed(ed.get("A")), ["c"]);
});

test("curved connector: both ends follow, interior bend is preserved", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const curved = { ...connector("c", "arrow", A, B, RIGHT, LEFT), roundness: { type: 2 } };
  const mid = { ...curved, ...absolutePointsToPatchLocal([{ x: 120, y: 40 }, { x: 260, y: -60 }, { x: 400, y: 40 }]) };
  const ed = createEditor(link([A, B], mid).concat(mid));
  ed.move("B", 0, 100);
  const pts = absPoints(ed.get("c"));
  assert.equal(pts.length, 3);
  assertAt(pts[1], 260, -60, "bend untouched");
  assertAt(pts[2], 400, 140, "end follows B");
  assertAt(pts[0], 120, 40, "start stays on A");
  assert.ok(ed.get("c").roundness);
});

test("manual endpoint drag unbinds ONLY that end, and boundElements follows", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)));
  ed.select("c");
  const p = ends(ed.get("c"));
  ed.replace(ed.scene.map((el) => (el.id === "c" ? { ...el, ...absolutePointsToPatchLocal([p.start, { x: 520, y: 260 }]), version: el.version + 1 } : el)));
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: null });
  assertAt(ends(ed.get("c")).end, 520, 260, "dragged end stays where the user put it");
  assertAt(ends(ed.get("c")).start, 120, 40);
  assert.deepEqual(listed(ed.get("A")), ["c"]);
  assert.deepEqual(listed(ed.get("B")), [], "target no longer lists the arrow");
  ed.move("A", 0, 40); // the still-bound end keeps following
  assertAt(ends(ed.get("c")).start, 120, 80);
  assertAt(ends(ed.get("c")).end, 520, 260);
});

test("an UNSELECTED connector whose end moved is re-glued, never unbound", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "line", A, B, RIGHT, LEFT)));
  ed.replace(ed.scene.map((el) => (el.id === "c" ? { ...el, ...absolutePointsToPatchLocal([{ x: 120, y: 40 }, { x: 300, y: 220 }]), version: el.version + 1 } : el)));
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  assertGlued(ed, "c");
});

test("reconcile is idempotent: a settled scene produces no patches and no loop", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0); const T = text("T", 200, 300);
  const c1 = connector("c1", "arrow", A, B, RIGHT, LEFT); const c2 = connector("c2", "line", B, T, BOTTOM, TOP);
  const ed = createEditor(link(link([A, B, T], c1), c2).concat(c1, c2));
  ed.move("B", 40, 40); ed.move("T", -20, 10);
  assert.equal(ed.settle(), 0, "second settle pass must be a no-op");
  const memory = createConnectorMemory();
  reconcileConnectors(ed.scene, { memory });
  const again = reconcileConnectors(ed.scene, { memory });
  assert.equal(again.patches.size + again.shapePatches.size, 0);
});

/* ---------- boundElements consistency ---------- */
test("boundElements lists every bound arrow once, never a line, and several arrows on one shape do not overwrite each other", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const a1 = connector("a1", "arrow", A, B, RIGHT, LEFT); const a2 = connector("a2", "arrow", A, B, RIGHT, LEFT);
  const ln = connector("ln", "line", A, B, RIGHT, LEFT);
  const ed = createEditor([A, B, a1, a2, ln]); // shapes start with EMPTY boundElements (e.g. loaded from an older file)
  assert.deepEqual(listed(ed.get("A")), ["a1", "a2"]);
  assert.deepEqual(listed(ed.get("B")), ["a1", "a2"]);
  assert.ok(!JSON.stringify(ed.get("A").boundElements).includes("ln"));
});

test("boundElements keeps non-arrow entries (bound text) untouched", () => {
  const A = rect("A", 0, 0, 120, 80, { boundElements: [{ id: "label", type: "text" }] }); const B = rect("B", 400, 0);
  const arrow = connector("c", "arrow", A, B, RIGHT, LEFT);
  const ed = createEditor([A, B, arrow]);
  assert.deepEqual(ed.get("A").boundElements, [{ id: "label", type: "text" }, { id: "c", type: "arrow" }]);
});

/* ---------- History, copy / duplicate, delete, save / reload ---------- */
test("undo / redo: shape geometry restored by history re-glues the connector (no history entries needed)", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const ed = createEditor(sceneOf(A, B, connector("c", "arrow", A, B, RIGHT, LEFT)));
  ed.move("B", 0, 200);
  const moved = ed.scene;
  // History restores only the shape (the connector patches were NEVER-captured), leaving the arrow stale.
  ed.replace(moved.map((el) => (el.id === "B" ? { ...el, y: 0, version: el.version + 1 } : el)));
  assertAt(ends(ed.get("c")).end, 400, 40, "undo: end back on B");
  assert.deepEqual(bound(ed.get("c")), { start: "A", end: "B" });
  ed.replace(ed.scene.map((el) => (el.id === "B" ? { ...el, y: 200, version: el.version + 1 } : el)));
  assertAt(ends(ed.get("c")).end, 400, 240, "redo: end follows B again");
  assertGlued(ed, "c");
});

test("duplicate: every connector lands on its clone and every clone lists its arrows", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const a1 = connector("a1", "arrow", A, B, RIGHT, LEFT); const a2 = connector("a2", "arrow", A, B, TOP, TOP);
  const ed = createEditor(link(link([A, B], a1), a2).concat(a1, a2), { native: false });
  const shift = (el, id) => ({ ...el, id, y: el.y + 300, version: el.version + 1 });
  const A2 = { ...shift(A, "A2"), boundElements: [] }; const B2 = { ...shift(B, "B2"), boundElements: [] };
  const c1 = { ...shift(a1, "c1"), boundElements: null }; const c2 = { ...shift(a2, "c2"), boundElements: null };
  ed.replace([...ed.scene, A2, B2, c1, c2]);
  assert.deepEqual(bound(ed.get("c1")), { start: "A2", end: "B2" });
  assert.deepEqual(bound(ed.get("c2")), { start: "A2", end: "B2" });
  assert.deepEqual(listed(ed.get("A2")), ["c1", "c2"]);
  assert.deepEqual(listed(ed.get("B2")), ["c1", "c2"]);
  assert.deepEqual(listed(ed.get("A")), ["a1", "a2"], "originals untouched");
  ed.move("B2", 60, 0);
  assertGlued(ed, "c1"); assertGlued(ed, "c2"); assertGlued(ed, "a1");
});

test("duplicate of text-connected elements maps onto the cloned text", () => {
  const A = rect("A", 0, 0); const T = text("T", 400, 20);
  const arrow = connector("a", "arrow", A, T, RIGHT, LEFT);
  const ed = createEditor(link([A, T], arrow).concat(arrow), { native: false });
  const shift = (el, id) => ({ ...el, id, y: el.y + 300, version: el.version + 1 });
  ed.replace([...ed.scene, { ...shift(A, "A2"), boundElements: [] }, { ...shift(T, "T2"), boundElements: [] }, { ...shift(arrow, "a2"), boundElements: null }]);
  assert.deepEqual(bound(ed.get("a2")), { start: "A2", end: "T2" });
  assert.deepEqual(listed(ed.get("T2")), ["a2"]);
});

test("copy / paste: remapConnectorBindingIds + reconcile keep arrows and lines attached to the pasted shapes", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const arrow = connector("a", "arrow", A, B, RIGHT, LEFT); const ln = connector("l", "line", A, B, BOTTOM, BOTTOM);
  const ed = createEditor(link([A, B], arrow).concat(arrow, ln));
  const idMap = new Map([["A", "A9"], ["B", "B9"], ["a", "a9"], ["l", "l9"]]);
  const clone = (el) => remapIds(JSON.parse(JSON.stringify({ ...el, id: idMap.get(el.id), y: el.y + 500, ...(el.points ? {} : {}), boundElements: el.type === "rectangle" ? [] : el.boundElements })), idMap);
  const pasted = [A, B, arrow, ln].map(clone).map((el) => (el.points ? { ...el, y: el.y } : el));
  ed.replace([...ed.scene, ...pasted]);
  assert.deepEqual(bound(ed.get("a9")), { start: "A9", end: "B9" });
  assert.equal(ed.get("l9").customData.connectorBinding.start.elementId, "A9");
  ed.move("A9", 0, 40);
  assertGlued(ed, "a9"); assertGlued(ed, "l9");
  assertGlued(ed, "a"); // originals unaffected
});

test("delete a connected element: connectors keep their records, undo restores a glued connection", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const arrow = connector("a", "arrow", A, B, RIGHT, LEFT); const ln = connector("l", "line", A, B, BOTTOM, BOTTOM);
  const ed = createEditor(link([A, B], arrow).concat(arrow, ln));
  const before = ed.scene;
  ed.replace(before.map((el) => (el.id === "B" ? { ...el, isDeleted: true, version: el.version + 1 } : el)));
  assert.deepEqual(bound(ed.get("a")), { start: "A", end: "B" }, "arrow record kept for undo");
  assert.ok(ed.get("l").customData.connectorBinding.end, "line mirror kept for undo");
  ed.replace(ed.scene.map((el) => (el.id === "B" ? { ...el, isDeleted: false, y: 120, version: el.version + 1 } : el)));
  assertGlued(ed, "a"); assertGlued(ed, "l");
  assertAt(ends(ed.get("a")).end, 400, 160);
});

test("delete for good: a line whose target vanished is unbound, an arrow is left to Excalidraw", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0);
  const arrow = connector("a", "arrow", A, B, RIGHT, LEFT); const ln = connector("l", "line", A, B, BOTTOM, BOTTOM);
  const ed = createEditor(link([A, B], arrow).concat(arrow, ln));
  ed.replace(ed.scene.filter((el) => el.id !== "B"));
  assert.equal(ed.get("l").endBinding, null);
  assert.ok(ed.get("l").startBinding);
  assert.equal(ed.get("a").endBinding?.elementId, "B");
});

test("save / reload: JSON round trip keeps bindings; stripped Excalidraw records are adopted and still follow", () => {
  const A = rect("A", 0, 0); const B = rect("B", 400, 0); const T = text("T", 200, 300);
  const arrow = connector("a", "arrow", A, B, RIGHT, LEFT); const ln = connector("l", "line", B, T, BOTTOM, TOP);
  const saved = JSON.parse(JSON.stringify(link([A, B, T], arrow).concat(arrow, ln)));
  const ed = createEditor(saved);
  ed.move("B", 30, 60);
  assertGlued(ed, "a"); assertGlued(ed, "l");
  // Excalidraw's restore() keeps only its own binding fields (no side / normalizedOffset) and drops line bindings.
  const restored = JSON.parse(JSON.stringify(saved)).map((el) => {
    if (el.id === "a") return { ...el, startBinding: { elementId: "A", focus: 0, gap: 0, fixedPoint: [1, 0.5] }, endBinding: { elementId: "B", focus: 0, gap: 0, fixedPoint: [0, 0.5] } };
    if (el.id === "l") return { ...el, startBinding: null, endBinding: null };
    return el;
  });
  const ed2 = createEditor(restored);
  assert.ok(ed2.get("a").startBinding.normalizedOffset && ed2.get("a").endBinding.normalizedOffset, "native records adopted");
  assert.ok(ed2.get("l").customData.connectorBinding.start, "line mirror survives the restore");
  ed2.move("A", 0, 50); ed2.move("B", 25, -30);
  assertGlued(ed2, "a");
  assert.deepEqual(listed(ed2.get("A")), ["a"]);
});

/* ---------- drawing beside, across and inside other objects ---------- */

const label = { id: "T", type: "text", x: 300, y: 300, width: 160, height: 25, angle: 0, text: "Hello" };
const P = (x, y) => ({ x, y });
const attachedTo = (points, shapes, options) => { const r = resolveConnectorEnds(points, shapes, options); return [r.start?.shapeId ?? null, r.end?.shapeId ?? null]; };

test("lines drawn along, through or inside one object stay as drawn", () => {
  for (const [name, a, b] of [
    ["underline", P(300, 331), P(460, 331)], ["long underline", P(298, 331), P(700, 331)], ["strike-through", P(290, 312), P(470, 312)],
    ["bar beside text", P(292, 295), P(292, 330)], ["inside text", P(330, 312), P(380, 312)],
  ]) assert.deepEqual(attachedTo([a, b], [label]), [null, null], name);
  const frame = box("B1", 300, 300, 200, 120);
  assert.deepEqual(attachedTo([P(292, 310), P(292, 400)], [frame]), [null, null], "along a side");
  assert.deepEqual(attachedTo([P(305, 330), P(340, 305)], [frame]), [null, null], "across a corner");
  assert.deepEqual(attachedTo([P(320, 320), P(460, 400)], [frame], { nativeIds: { start: "B1", end: "B1" } }), [null, null], "inside an unfilled box");
  assert.deepEqual(attachedTo([P(300, 360), P(500, 360)], [frame]), ["B1", "B1"], "a divider from side to side stays attached");
  assert.deepEqual(attachedTo([P(300, 300), P(500, 310), P(400, 420), P(302, 302)], [frame]), [null, null], "a closed outline");
});

test("a line that starts on an object leaves it where it crosses the border, without bending", () => {
  const { start } = resolveConnectorEnds([P(350, 312), P(650, 312)], [label]);
  near(start.x, 460, 1e-3); assert.equal(start.side, "right");
  const frame = box("B1", 300, 300, 200, 120);
  const native = resolveConnectorEnds([P(400, 350), P(700, 350)], [frame], { nativeIds: { start: "B1" } }).start;
  near(native.x, 500, 1e-3); assert.ok(Math.abs(native.y - 350) <= 10);
  assert.equal(resolveConnectorEnds([P(400, 350), P(900, 350)], [box("Big", 0, 0, 800, 700)], { nativeIds: { start: "Big" } }).start, null, "not pulled across a large container");
});

test("a line pointing at an object still attaches; Alt keeps it free", () => {
  assert.deepEqual(attachedTo([P(100, 100), P(192 + 200, 292)], [label]), [null, "T"]);
  assert.deepEqual(attachedTo([P(100, 100), P(392, 292)], [label], { bypass: true }), [null, null]);
  assert.equal(resolveConnectorEnd(P(300, 331), P(700, 331), [label]), null);
  assert.equal(resolveConnectorEnd(P(380, 331), P(380, 500), [label]).shapeId, "T");
});

test("editing a line writes back deleted elements too", () => {
  const editor = readFileSync(new URL("../src/components/app/ArrowVertexEditor.jsx", import.meta.url), "utf8");
  assert.match(editor, /const wholeScene = \(api\) => api\.getSceneElementsIncludingDeleted/);
  assert.doesNotMatch(editor, /elements: api\.getSceneElements\(\)/);
});

test("starting just inside an unfilled box attaches to the near edge, not across the box", () => {
  const start = resolveConnectorEnds([P(320, 310), P(700, 500)], [box("B1", 300, 300, 200, 120)]).start;
  near(start.y, 300); assert.ok(Math.abs(start.x - 320) < 1);
});

test("links drawn over the canvas do not block drawing tools", () => {
  const css = readFileSync(new URL("../src/components/app/CanvasLinkPills.css", import.meta.url), "utf8");
  assert.match(css, /data-canvas-tool="line"[\s\S]*\.sk-link-pill, \.sk-link-card, \.sk-code-copy-chip\) \{ pointer-events: none; \}/);
  assert.match(readFileSync(new URL("../src/components/app/SketchiziCanvas.jsx", import.meta.url), "utf8"), /data-canvas-tool=\{/);
});

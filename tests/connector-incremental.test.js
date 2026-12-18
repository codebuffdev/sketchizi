import test from "node:test";
import assert from "node:assert/strict";
import {
  applyReconcile, createConnectorMemory, getBindingChanges, reconcileConnectors, resolveSmartBinding,
} from "../src/features/canvas/connectorBinding.js";

// Deterministic PRNG so failures are reproducible.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
const box = (id, x, y, w, h, type = "rectangle") => ({ id, type, x, y, width: w, height: h, angle: 0, version: 1, boundElements: [] });

function buildScene(rand, shapes = 24, links = 30) {
  const els = [];
  for (let i = 0; i < shapes; i += 1) {
    els.push(box(`S${i}`, (i % 6) * 260, Math.floor(i / 6) * 180, 120 + Math.round(rand() * 60), 70 + Math.round(rand() * 40), ["rectangle", "ellipse", "diamond"][i % 3]));
  }
  for (let k = 0; k < links; k += 1) {
    const a = els[Math.floor(rand() * shapes)];
    let b = els[Math.floor(rand() * shapes)];
    if (b === a) b = els[(shapes + els.indexOf(a) + 1) % shapes];
    const pa = { x: a.x + a.width, y: a.y + a.height / 2 };
    const pb = { x: b.x, y: b.y + b.height / 2 };
    const type = rand() < 0.5 ? "line" : "arrow";
    let c = { id: `C${k}`, type, x: pa.x, y: pa.y, width: Math.abs(pb.x - pa.x), height: Math.abs(pb.y - pa.y), angle: 0, version: 1, points: [[0, 0], [pb.x - pa.x, pb.y - pa.y]] };
    const shapesOnly = els.filter((e) => e.id.startsWith("S"));
    const s = resolveSmartBinding(pa, shapesOnly);
    const e = resolveSmartBinding(pb, shapesOnly);
    if (s) c = { ...c, ...getBindingChanges(c, "start", s, els).patch };
    if (e) c = { ...c, ...getBindingChanges(c, "end", e, els).patch };
    els.push(c);
  }
  return els;
}

const clone = (memory) => ({
  ids: memory.ids && new Set(memory.ids), sig: new Map(memory.sig), ends: new Map(memory.ends),
  ver: null, byId: null, byShape: null, connIdx: null, prevTargets: memory.prevTargets, pendingEnds: memory.pendingEnds, pass: memory.pass,
});
const normal = (result) => JSON.stringify({ p: [...result.patches].sort(), s: [...result.shapePatches].sort() });

test("incremental reconcile gives exactly the full pass's result through random moves, resizes, deletes and undo", () => {
  for (let seed = 1; seed <= 60; seed += 1) {
    const rand = rng(seed);
    let scene = buildScene(rand);
    const memory = createConnectorMemory();
    scene = applyReconcile(scene, reconcileConnectors(scene, { memory }));
    const history = [];
    for (let step = 0; step < 40; step += 1) {
      history.push(scene);
      const r = rand();
      const target = scene[Math.floor(rand() * scene.length)];
      if (r < 0.55 && target.id.startsWith("S")) {
        scene = scene.map((e) => (e.id === target.id ? { ...e, x: e.x + Math.round((rand() - 0.5) * 80), y: e.y + Math.round((rand() - 0.5) * 80), version: e.version + 1 } : e));
      } else if (r < 0.7 && target.id.startsWith("S")) {
        scene = scene.map((e) => (e.id === target.id ? { ...e, width: e.width + 30, version: e.version + 1 } : e));
      } else if (r < 0.8) {
        scene = scene.map((e) => (e.id === target.id ? { ...e, isDeleted: !e.isDeleted, version: e.version + 1 } : e));
      } else if (r < 0.85 && target.id.startsWith("S")) {
        // Removed outright (no tombstone) while a new shape appears: the element count stays the same.
        scene = scene.filter((e) => e.id !== target.id).concat(box(`N${seed}-${step}`, Math.round(rand() * 1200), Math.round(rand() * 600), 120, 80));
      } else if (r < 0.9 && history.length > 2) {
        scene = history[history.length - 2]; // undo-like restore of older objects (no version bump)
      } // else: no-op pass (pan / zoom)
      // Connector-specific operations: an endpoint dragged by the user (selected), a connector mid-drag (active),
      // a connector removed outright.
      let activeIds = [];
      let selectedIds = [];
      const connectors = scene.filter((e) => e.id.startsWith("C") && !e.isDeleted);
      const pick = connectors[Math.floor(rand() * connectors.length)];
      const op = rand();
      if (pick && op < 0.1) {
        selectedIds = [pick.id];
        scene = scene.map((e) => (e.id === pick.id ? { ...e, points: [e.points[0], [e.points[1][0] + 90, e.points[1][1] + 40]], version: e.version + 1 } : e));
      } else if (pick && op < 0.18) {
        activeIds = [pick.id];
        scene = scene.map((e) => (e.id === pick.id ? { ...e, x: e.x + 5, version: e.version + 1 } : e));
      } else if (pick && op < 0.22) {
        scene = scene.filter((e) => e.id !== pick.id);
      }
      const full = clone(memory); full.ver = null; // forces a complete pass over the same memory
      const expected = reconcileConnectors(scene, { memory: full, activeIds, selectedIds });
      const actual = reconcileConnectors(scene, { memory, activeIds, selectedIds });
      assert.equal(normal(actual), normal(expected), `seed ${seed}, step ${step}`);
      // Usually the patches are applied (as the canvas does); sometimes they are not, and must be found again.
      if (rand() < 0.85) scene = applyReconcile(scene, actual);
    }
  }
});

test("a drag on a big board re-examines only the moved shape's connectors", () => {
  const rand = rng(99);
  let scene = buildScene(rand, 300, 400);
  const memory = createConnectorMemory();
  scene = applyReconcile(scene, reconcileConnectors(scene, { memory }));
  reconcileConnectors(scene, { memory });
  let incremental = 0;
  for (let frame = 0; frame < 60; frame += 1) {
    scene = scene.map((e) => (e.id === "S5" ? { ...e, x: e.x + 3, version: e.version + 1 } : e));
    const t0 = performance.now();
    const result = reconcileConnectors(scene, { memory });
    incremental += performance.now() - t0;
    scene = applyReconcile(scene, result);
  }
  const t1 = performance.now();
  for (let frame = 0; frame < 60; frame += 1) {
    const full = clone(memory); full.ver = null;
    reconcileConnectors(scene, { memory: full });
  }
  const fullTime = performance.now() - t1;
  console.log(`reconcile per frame: incremental ${(incremental / 60).toFixed(2)}ms, full ${(fullTime / 60).toFixed(2)}ms`);
  assert.ok(incremental < fullTime / 2, `incremental ${incremental.toFixed(1)}ms should be well under full ${fullTime.toFixed(1)}ms`);
});

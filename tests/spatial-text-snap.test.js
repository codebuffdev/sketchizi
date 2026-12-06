import test from "node:test";
import assert from "node:assert/strict";
import { collectSnapTargets, computeAlignmentSnap, snapThresholdScene, visibleSceneRect } from "../src/features/canvas/spatialText/alignmentSnap.js";

const box = (x, y, width, height, id = "t") => ({ x, y, width, height, id });

test("6px threshold in screen space converts with zoom", () => {
  assert.equal(snapThresholdScene(1), 6);
  assert.equal(snapThresholdScene(2), 3);
  assert.equal(snapThresholdScene(0.5), 12);
});

test("left edge snaps within 6px and produces a guide on the target edge", () => {
  const r = computeAlignmentSnap(box(104, 300, 100, 40, "m"), [box(100, 0, 80, 40)]);
  assert.equal(r.dx, -4);
  assert.equal(r.dy, 0);
  const g = r.guides.find((x) => x.axis === "x");
  assert.ok(g && g.position === 100);
});

test("7px away does not snap (threshold is 6)", () => {
  const r = computeAlignmentSnap(box(107, 300, 100, 40, "m"), [box(100, 0, 80, 40)]);
  assert.equal(r.dx, 0);
  assert.deepEqual(r.guides.filter((g) => g.axis === "x"), []);
});

test("right edge to right edge", () => {
  const r = computeAlignmentSnap(box(60, 500, 34, 20, "m"), [box(0, 0, 100, 20)]);
  assert.equal(r.dx, 6); // right edge 94 -> 100; centre 77 and left 60 are >6px from any target line
});

test("horizontal centre axis snaps (centres align) and is reported as a centre guide", () => {
  // moving centre x = 50; target 168 wide at -30 -> centre 54 (4px away); its edges (-30, 138) are far away.
  const near = computeAlignmentSnap(box(0, 0, 100, 40, "m"), [box(-30, 200, 168, 40)]);
  assert.equal(near.dx, 4);
  assert.equal(near.guides.find((g) => g.axis === "x").kind, "center");
  // 10px apart -> no snap
  assert.equal(computeAlignmentSnap(box(0, 0, 100, 40, "m"), [box(-30, 200, 180, 40)]).dx, 0);
});

test("vertical: top, bottom and centre-y", () => {
  assert.equal(computeAlignmentSnap(box(0, 103, 50, 50, "m"), [box(300, 100, 50, 200)]).dy, -3); // top -> top
  assert.equal(computeAlignmentSnap(box(0, 450, 50, 48, "m"), [box(300, 0, 50, 500)]).dy, 2); // bottom 498 -> 500
  const mid = computeAlignmentSnap(box(0, 480, 50, 40, "m"), [box(300, 0, 50, 1000)]); // centre 500 -> 500
  assert.equal(mid.dy, 0);
  const mid2 = computeAlignmentSnap(box(0, 484, 50, 40, "m"), [box(300, 0, 50, 1000)]); // centre 504 -> 500
  assert.equal(mid2.dy, -4);
});

test("picks the closest candidate across targets", () => {
  const r = computeAlignmentSnap(box(103, 500, 40, 40, "m"), [box(100, 0, 10, 10), box(105, 0, 10, 10)]);
  assert.equal(r.dx, 2);
});

test("guide spans the moving box and the target", () => {
  const r = computeAlignmentSnap(box(100, 300, 50, 50, "m"), [box(100, 0, 50, 50)]);
  const g = r.guides.find((x) => x.axis === "x" && x.position === 100);
  assert.equal(g.start, 0);
  assert.equal(g.end, 350);
});

test("zoom changes the effective scene tolerance (5 scene px is a snap at zoom 1 but not at zoom 3)", () => {
  const m = box(105, 300, 50, 50, "m");
  const t = [box(100, 0, 50, 50)];
  assert.equal(computeAlignmentSnap(m, t, { zoom: 1 }).dx, -5);
  assert.equal(computeAlignmentSnap(m, t, { zoom: 3 }).dx, 0);
  assert.equal(computeAlignmentSnap(m, t, { zoom: 0.5 }).dx, -5);
});

test("disabled (Alt held) and empty targets never snap or draw guides", () => {
  assert.deepEqual(computeAlignmentSnap(box(104, 0, 10, 10, "m"), [box(100, 0, 10, 10)], { disabled: true }), { dx: 0, dy: 0, guides: [] });
  assert.deepEqual(computeAlignmentSnap(box(1, 1, 1, 1, "m"), []), { dx: 0, dy: 0, guides: [] });
});

test("collectSnapTargets skips moving, deleted, connectors, shape-bound text and off-screen elements", () => {
  const elements = [
    { id: "a", type: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    { id: "m", type: "text", x: 0, y: 0, width: 10, height: 10 },
    { id: "d", type: "rectangle", x: 0, y: 0, width: 10, height: 10, isDeleted: true },
    { id: "ar", type: "arrow", x: 0, y: 0, width: 10, height: 10 },
    { id: "bt", type: "text", containerId: "a", x: 0, y: 0, width: 10, height: 10 },
    { id: "far", type: "rectangle", x: 50000, y: 0, width: 10, height: 10 },
  ];
  const t = collectSnapTargets(elements, new Set(["m"]), visibleSceneRect({ scrollX: 0, scrollY: 0, zoom: 1 }, 1000, 800));
  assert.deepEqual(t.map((x) => x.id), ["a"]);
});

test("visibleSceneRect follows scroll and zoom", () => {
  assert.deepEqual(visibleSceneRect({ scrollX: -100, scrollY: -50, zoom: { value: 2 } }, 1000, 600), { x: 100, y: 50, width: 500, height: 300 });
});

import { applySnapDelta, computeSpatialSnapForSelection, toDisplayGuides, unionBox } from "../src/features/canvas/spatialText/spatialSnapRuntime.js";

const text = (id, x, y, w = 100, h = 30) => ({ id, type: "text", x, y, width: w, height: h, version: 1 });
const rect = (id, x, y, w = 100, h = 30) => ({ id, type: "rectangle", x, y, width: w, height: h });
const view = { zoom: 1, scrollX: 0, scrollY: 0 };

test("runtime: snaps a dragged free-text element to a neighbour and bumps versions", () => {
  const els = [text("a", 103, 300), rect("b", 100, 0)];
  const snap = computeSpatialSnapForSelection(els, new Set(["a"]), view, { width: 1000, height: 800 });
  assert.equal(snap.dx, -3);
  const next = applySnapDelta(els, snap);
  assert.equal(next[0].x, 100);
  assert.equal(next[0].version, 2);
  assert.equal(next[1], els[1], "untouched elements keep identity");
});

test("runtime: mixed selection (shape + text) is left to the existing guides", () => {
  const els = [text("a", 103, 300), rect("s", 500, 500), rect("b", 100, 0)];
  assert.equal(computeSpatialSnapForSelection(els, new Set(["a", "s"]), view, { width: 1000, height: 800 }), null);
});

test("runtime: code and markdown images snap too; multi-select snaps as one union box", () => {
  const md = { id: "m", type: "image", x: 203, y: 300, width: 50, height: 50, customData: { markdownBox: { source: "x" } } };
  const code = { id: "c", type: "image", x: 303, y: 400, width: 50, height: 50, customData: { codeBlock: { code: "x" } } };
  const els = [md, code, rect("t", 200, 0)];
  const snap = computeSpatialSnapForSelection(els, new Set(["m", "c"]), view, { width: 1000, height: 800 });
  assert.equal(snap.dx, -3);
  assert.deepEqual(snap.ids.sort(), ["c", "m"]);
  assert.deepEqual(unionBox([md, code]), { x: 203, y: 300, width: 150, height: 150 });
});

test("runtime: Alt (disabled) and empty selection never snap; display guides use the crisp snap kind", () => {
  const els = [text("a", 103, 300), rect("b", 100, 0)];
  const off = computeSpatialSnapForSelection(els, new Set(["a"]), view, { width: 1000, height: 800 }, { disabled: true });
  assert.equal(off.dx, 0);
  assert.equal(computeSpatialSnapForSelection(els, new Set(), view, {}), null);
  const on = computeSpatialSnapForSelection(els, new Set(["a"]), view, { width: 1000, height: 800 });
  assert.ok(toDisplayGuides(on.guides).every((g) => g.kind === "snap"));
});

test("runtime: zero delta returns the same array (no needless scene writes)", () => {
  const els = [text("a", 100, 300)];
  assert.equal(applySnapDelta(els, { dx: 0, dy: 0, ids: ["a"] }), els);
});

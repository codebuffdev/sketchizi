import test from "node:test";
import assert from "node:assert/strict";
import { outerBox, restLines, selectionBox, snapShift, snapTargets } from "../src/features/canvas/dragSnap.js";

const box = (id, x, y, width = 100, height = 25, more = {}) => ({ id, type: "rectangle", x, y, width, height, ...more });
const words = (id, x, y, width = 100, height = 25, more = {}) => box(id, x, y, width, height, { type: "text", text: id, fontSize: 20, ...more });
const at = (elements, zoom = 1) => {
  const ids = new Set(["m"]), moving = selectionBox(elements, ids), targets = snapTargets(elements, ids), { dx, dy } = snapShift(moving, targets, zoom);
  const rest = { ...moving, left: moving.left + dx, right: moving.right + dx, top: moving.top + dy, bottom: moving.bottom + dy };
  return { dx, dy, ...restLines(rest, targets, zoom) };
};

test("a text a few pixels off comes to stand exactly under the other, with one line from top to bottom", () => {
  const r = at([words("a", 174, 180, 90), words("m", 170, 275, 90)]);
  assert.deepEqual([r.dx, r.dy], [4, 0]);
  assert.deepEqual(r.lines, [{ axis: "x", at: 174, from: 180, to: 300 }]);
  assert.deepEqual(r.gaps, []);
});

test("nothing near: it moves freely and shows nothing; how near is counted on screen, not in the drawing", () => {
  const far = [box("a", 0, 0), box("m", 47, 200, 20, 20)];
  assert.deepEqual(at([box("a", 0, 0), box("m", 7, 200, 60, 20)]).lines, []);
  assert.equal(at([box("a", 0, 0), box("m", 5, 200, 60, 20)]).dx, -5);
  assert.equal(at([box("a", 0, 0), box("m", 5, 200, 60, 20)], 2).dx, 0);
  assert.equal(at(far).dx, 47 + 10 - 50 > 6 ? 0 : -(57 - 50));
  assert.deepEqual(at([box("a", 0, 0), box("m", 3, 5000)]).lines, [], "too far away to be meant");
});

test("an edge wins over a middle when both are near, and the nearer thing over the farther", () => {
  assert.equal(at([words("a", 100, 0, 100), words("m", 103, 60, 90)]).dx, -3, "left edges, though the middles are only 2 apart");
  assert.equal(at([box("a", 100, 0), box("b", 106, 100), box("m", 103, 200)]).dx, 3);
});

test("under a tall picture the left edge still counts, though the words above are most of a screen away", () => {
  const note = [words("26. graph", 554, 115, 40, 12), box("picture", 612, 158, 590, 1000), words("m", 562, 1200, 40, 12)];
  const r = at(note);
  assert.equal(r.dx, -8);
  assert.deepEqual(r.lines, [{ axis: "x", at: 554, from: 115, to: 1212 }]);
  assert.equal(at([box("a", 100, 0, 100), box("m", 157, 900, 40)]).dx, 0, "right edges and middles only close by");
  assert.equal(at([words("a", 100, 0), words("b", 106, 1100), words("m", 103, 1200)]).dx, 3, "close by wins");
  assert.equal(at([words("a", 100, 0), words("m", 111, 60, 60)]).dx, 0);
});

test("right edges, middles, tops and the feet of words of two sizes", () => {
  assert.equal(at([box("a", 100, 0, 100), box("m", 158, 60, 40)]).dx, 2);
  assert.equal(at([box("a", 100, 0, 100), box("m", 127, 60, 50)]).dx, -2);
  assert.equal(at([box("a", 0, 100), box("m", 200, 103)]).dy, -3);
  const r = at([words("a", 0, 100, 100, 50, { fontSize: 40 }), words("m", 200, 122, 60, 25)]);
  assert.ok(Math.abs(r.dy - (150 - 8.8 - (147 - 4.4))) < 1e-9);
});

test("equal gaps: between two, and in a row after two or before two; both gaps are shown", () => {
  const between = at([box("a", 0, 0, 20, 20), box("m", 44, 0, 20, 20), box("b", 90, 0, 20, 20)]);
  assert.equal(between.dx, 1);
  assert.deepEqual(between.gaps, [{ axis: "x", at: 10, from: 20, to: 45 }, { axis: "x", at: 10, from: 65, to: 90 }]);
  const column = at([box("a", 0, 0), box("b", 0, 65), box("m", 0, 133)]);
  assert.equal(column.dy, -3);
  assert.deepEqual(column.gaps.map((gap) => gap.to - gap.from), [40, 40]);
  assert.equal(at([box("m", 0, 3), box("a", 0, 65), box("b", 0, 130)]).dy, -3);
});

test("what cannot be lined up with: lines, labels in shapes, deleted things, what moves along in a frame", () => {
  const others = [
    box("line", 3, 60, 100, 0, { type: "arrow", points: [[0, 0], [100, 0]] }), words("label", 3, 80, 20, 20, { containerId: "x" }),
    box("gone", 3, 100, 20, 20, { isDeleted: true }), box("child", 3, 10, 20, 20, { frameId: "m" }),
  ];
  assert.deepEqual(snapTargets([...others, box("m", 0, 0, 200, 50, { type: "frame" })], new Set(["m"])), []);
  assert.equal(selectionBox(others, new Set(["nobody"])), null);
});

test("a triangle is a shape to line up with, though it is made of a line", () => {
  assert.equal(at([box("t", 100, 0, 80, 60, { type: "line", points: [[40, 0], [80, 60], [0, 60], [40, 0]] }), box("m", 104, 200, 30, 30)]).dx, -4);
});

test("the box of a turned shape and of a line is the one that is seen; several things move as one", () => {
  const turned = outerBox(box("a", 0, 0, 100, 20, { angle: Math.PI / 2 }));
  assert.deepEqual(Object.values(turned).map(Math.round), [40, -40, 60, 60]);
  assert.deepEqual(outerBox(box("l", 50, 50, 40, 30, { type: "line", points: [[0, 0], [-40, 30]] })), { left: 10, top: 50, right: 50, bottom: 80 });
  const both = selectionBox([box("a", 0, 0, 10, 10), box("b", 40, 50, 10, 10)], new Set(["a", "b"]));
  assert.deepEqual([both.left, both.top, both.right, both.bottom], [0, 0, 50, 60]);
});

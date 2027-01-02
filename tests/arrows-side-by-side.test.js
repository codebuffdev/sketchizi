import test from "node:test";
import assert from "node:assert/strict";
import { HOME_KEY, readConnectorBindings, resolveConnectorEnds, settleSnaps } from "../src/features/canvas/connectorBinding.js";
import { exportSelection } from "../src/features/export/exportSelection.js";
import { connector, createEditor, getAbsolutePoints, link, rect } from "./helpers/connector-scene-sim.js";

const RIGHT = { side: "right", normalizedOffset: { x: 1, y: 0.5 } };
const LEFT = { side: "left", normalizedOffset: { x: 0, y: 0.5 } };
const way = (ed, id) => getAbsolutePoints(ed.get(id)).map((p) => [Math.round(p.x), Math.round(p.y)]);
const draw = (points, shapes) => settleSnaps(points, resolveConnectorEnds(points, shapes, { scene: shapes, type: "arrow", nativeIds: { start: "A", end: "B" } }), shapes);
const arrowOf = (id, [a, b], { start, end }) => {
  const note = (snap) => (snap.loose ? { at: snap.normalizedOffset, home: snap.home || snap.normalizedOffset, loose: true } : undefined);
  const arrow = connector(id, "arrow", a, b, start, end);
  return { ...arrow, customData: { [HOME_KEY]: { start: note(start), end: note(end) } } };
};

test("an arrow drawn from inside to inside goes level with its boxes, and slants again when they move back", () => {
  const A = rect("A", 300, 250, 150, 80), B = rect("B", 700, 310, 150, 80);
  const snaps = draw([{ x: 375, y: 290 }, { x: 775, y: 350 }], [A, B]);
  assert.deepEqual([snaps.start.loose, snaps.end.loose], [true, true]);
  const c = arrowOf("c", [A, B], snaps), ed = createEditor([...link([A, B], c), c]), drawn = way(ed, "c");
  assert.notEqual(drawn[0][1], drawn[1][1]);
  ed.move("B", 0, -60);
  assert.deepEqual(way(ed, "c"), [[450, 290], [700, 290]]);
  ed.move("B", 0, 60);
  assert.deepEqual(way(ed, "c"), drawn);
});

test("an end put at a place on the border stays there", () => {
  const A = rect("A", 300, 250, 150, 80), B = rect("B", 700, 350, 150, 80);
  const snaps = draw([{ x: 451, y: 262 }, { x: 699, y: 418 }], [A, B]);
  assert.deepEqual([snaps.start.loose, snaps.end.loose], [undefined, undefined]);
  const c = connector("c", "arrow", A, B, snaps.start, snaps.end), ed = createEditor([...link([A, B], c), c]), offset = readConnectorBindings(ed.get("c")).start.normalizedOffset;
  ed.move("B", 0, -100);
  assert.deepEqual(readConnectorBindings(ed.get("c")).start.normalizedOffset, offset);
});

const there = (A, B) => connector("there", "arrow", A, B, RIGHT, LEFT), back = (A, B) => connector("back", "arrow", B, A, LEFT, RIGHT);
const pair = (...boxes) => {
  const [A, B] = boxes, one = there(A, B), ed = createEditor([...link([A, B], one), one]);
  assert.deepEqual(way(ed, "there"), [[450, 290], [700, 290]]);
  ed.replace([...link(ed.scene, back(A, B)), back(A, B)]);
  return ed;
};

test("there and back run side by side, on every side and after every move; alone again, an arrow returns to the middle", () => {
  const ed = pair(rect("A", 300, 250, 150, 80), rect("B", 700, 250, 150, 80));
  const apart = () => { const a = way(ed, "there"), b = way(ed, "back").reverse(); return a.map(([x, y], i) => [Math.abs(x - b[i][0]), Math.abs(y - b[i][1])]); };
  assert.deepEqual(apart(), [[0, 24], [0, 24]]);
  ed.move("B", -400, 250); // below
  assert.deepEqual(apart(), [[24, 0], [24, 0]]);
  ed.move("B", 400, -250);
  assert.deepEqual(apart(), [[0, 24], [0, 24]]);
  ed.move("B", 0, 130); // slanted: still beside each other
  assert.deepEqual(apart(), [[0, 24], [0, 24]]);
  ed.move("B", 0, -130);
  ed.patch("back", { isDeleted: true });
  assert.deepEqual(way(ed, "there"), [[450, 290], [700, 290]]);
  assert.equal(ed.get("there").customData?.[HOME_KEY], undefined);
});

test("low boxes put them closer, and a drawing that is only opened is left alone", () => {
  const ed = pair(rect("A", 300, 270, 150, 40), rect("B", 700, 270, 150, 40));
  assert.deepEqual([way(ed, "there")[0][1], way(ed, "back")[0][1]].sort(), [282, 298]);
  const A = rect("A", 300, 250, 150, 80), B = rect("B", 700, 250, 150, 80), one = there(A, B), two = back(A, B);
  const opened = createEditor([...link(link([A, B], one), two), one, two]);
  assert.deepEqual([way(opened, "there")[0][1], way(opened, "back")[0][1]], [290, 290]);
});

test("a selected frame is exported with what lies in it, a box with its words", () => {
  const on = (id, x, extra) => ({ id, type: "rectangle", x, y: 10, width: 50, height: 50, ...extra });
  const frame = { id: "f", type: "frame", x: 0, y: 0, width: 200, height: 200 };
  const scene = [on("a", 10, { frameId: "f" }), on("t", 20, { type: "text", containerId: "a", frameId: "f" }), on("x", 60, { type: "arrow", width: 400 }), on("b", 460), on("tb", 470, { type: "text", containerId: "b" }), on("gone", 10, { isDeleted: true, frameId: "f" }), frame];
  const take = (...ids) => { const { elements, exportingFrame } = exportSelection(scene, new Set(ids)); return [elements.map(({ id }) => id).join(), exportingFrame?.id]; };
  assert.deepEqual(take("f"), ["a,t,x,f", "f"]);
  assert.deepEqual(take("b"), ["b,tb", undefined]);
  assert.deepEqual(take("f", "b"), ["a,t,b,tb,f", undefined]);
  assert.deepEqual(take("a"), ["a,t", undefined]);
});

test("between tall boxes every arrow stays where it was drawn, and exactly level", () => {
  const A = rect("A", 300, 150, 150, 450), B = rect("B", 700, 150, 150, 450);
  const rungs = [200, 300, 500].map((y) => arrowOf(`r${y}`, [A, B], draw([{ x: 375, y }, { x: 775, y }], [A, B])));
  const ed = createEditor([...rungs.reduce((shapes, arrow) => link(shapes, arrow), [A, B]), ...rungs]);
  for (const step of [1, 1, 2, 3]) {
    ed.move("B", 0, step);
    for (const { id } of rungs) { const [a, b] = getAbsolutePoints(ed.get(id)); assert.ok(Math.abs(a.y - b.y) < 0.01, `${id} ${a.y} ${b.y}`); }
  }
  assert.deepEqual(rungs.map(({ id }) => way(ed, id)[0][1]), [204, 304, 504]);
});

test("arrows running down leave room for both labels, also when a label grows", () => {
  const A = rect("A", 300, 100, 200, 80), B = rect("B", 300, 400, 200, 80), BOTTOM = { side: "bottom", normalizedOffset: { x: 0.5, y: 1 } }, TOP = { side: "top", normalizedOffset: { x: 0.5, y: 0 } };
  const label = (of, width) => ({ id: `${of}-t`, type: "text", containerId: of, x: 0, y: 0, width, height: 25, angle: 0, version: 1, isDeleted: false, text: "x" });
  const one = connector("one", "arrow", A, B, BOTTOM, TOP, { boundElements: [{ type: "text", id: "one-t" }] }), two = connector("two", "arrow", B, A, TOP, BOTTOM, { boundElements: [{ type: "text", id: "two-t" }] });
  const ed = createEditor([...link([A, B], one), one, label("one", 30)]);
  ed.replace([...link(ed.scene, two), two, label("two", 50)]);
  const gap = () => Math.abs(way(ed, "one")[0][0] - way(ed, "two")[0][0]);
  assert.equal(gap(), 48);
  ed.patch("two-t", { width: 70 });
  assert.equal(gap(), 58);
});

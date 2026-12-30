import test from "node:test";
import assert from "node:assert/strict";
import { layoutGraph } from "../src/features/tasks/graphLayout.js";
import { routeAround } from "../src/features/tasks/graphRoutes.js";
import { GRAPH_CARD_HEIGHT as H } from "../src/features/tasks/taskModel.js";

const NOW = new Date(2026, 11, 30, 10).getTime();
const task = (id, extra = {}) => ({ id, title: id, status: "TODO", priority: 2, ...extra });
const link = (pair) => ({ id: pair, from: pair[0], to: pair[1] });
const lay = (ids, links, width = 1080, extra = {}) => layoutGraph([...ids].map((id) => task(id, extra[id])), links.map(link), width, NOW);
const apart = ({ places, cardWidth }) => {
  const all = [...places.values()];
  return all.every((a, i) => all.slice(i + 1).every((b) => a.x + cardWidth <= b.x || b.x + cardWidth <= a.x || a.y + H <= b.y || b.y + H <= a.y));
};

test("a chain runs from left to right on one row, each task after everything it waits for", () => {
  const { places } = lay("abcd", ["ab", "bc", "ac", "cd"]);
  const [a, b, c, d] = [..."abcd"].map((id) => places.get(id));
  assert.ok(a.x < b.x && b.x < c.x && c.x < d.x);
  assert.deepEqual([b.y, c.y, d.y], [a.y, a.y, a.y]);
});

test("branches get rows of their own, chains stand one below the other, and nothing overlaps", () => {
  const layout = lay("abcdefgh", ["ab", "ac", "bd", "ef", "gf"]);
  const y = (id) => layout.places.get(id).y;
  assert.equal(y("b"), y("a"));
  assert.ok(y("c") > y("b"));
  assert.ok(Math.min(y("e"), y("g")) > y("c"));
  assert.ok(apart(layout));
});

test("tasks without a link stand together underneath, as many in a row as fit", () => {
  const layout = lay("abcdefgh", ["ab"]);
  assert.equal(layout.looseCount, 6);
  assert.ok(layout.looseTop > layout.places.get("a").y + H);
  assert.equal(new Set([..."cdef"].map((id) => layout.places.get(id).y)).size, 1);
  assert.ok(layout.places.get("g").y > layout.places.get("c").y);
  assert.ok(layout.width <= 1080);
  assert.equal(lay("ab", []).looseTop, null, "no heading when nothing is linked");
  const phone = lay("abc", [], 358);
  assert.ok(phone.width <= 358);
  assert.equal(new Set([...phone.places.values()].map(({ x }) => x)).size, 1);
});

test("a chain of five still fits the page; a longer one goes on in the next row, never to the side", () => {
  const five = lay("abcde", ["ab", "bc", "cd", "de"]);
  assert.ok(five.width <= 1080 && five.cardWidth >= 160);
  assert.ok(apart(five));
  const links = ["ab", "bc", "cd", "de", "ef", "fg", "gh"];
  for (const width of [1080, 840, 358]) {
    const layout = lay("abcdefgh", links, width), all = [..."abcdefgh"].map((id) => layout.places.get(id));
    assert.ok(layout.width <= width, `${width}`);
    assert.ok(apart(layout));
    assert.ok(all.slice(1).every((card, i) => (card.y === all[i].y ? card.x > all[i].x : card.y > all[i].y && card.x === all[0].x)), "left to right, then from the left again");
    assert.equal(routeAround(links.map(link), layout.places, layout.cardWidth).size, new Set(all.map(({ y }) => y)).size - 1, "the line to the next row goes around the cards");
  }
});

test("the most urgent chain comes first, finished ones last, and the same tasks always stand the same", () => {
  const extra = { a: { status: "DONE" }, b: { status: "DONE" }, d: { dueDate: "2027-02-01" }, f: { dueDate: "2026-12-30" } };
  const make = () => lay("abcdef", ["ab", "cd", "ef"], 1080, extra);
  const y = (id) => make().places.get(id).y;
  assert.ok(y("f") < y("d") && y("d") < y("b"));
  assert.deepEqual([...make().places], [...make().places]);
});

test("a link to a hidden task is left out, a circle does not hang it, and many tasks are quick", () => {
  assert.equal(lay("ab", ["ax"]).looseCount, 2);
  assert.equal(lay("abc", ["ab", "bc", "ca"]).places.size, 3);
  const tasks = Array.from({ length: 500 }, (_, i) => task(String(i)));
  const start = performance.now();
  const layout = layoutGraph(tasks, tasks.slice(5).map((_, i) => ({ id: String(i), from: String(i), to: String(i + 5) })), 1080, NOW);
  assert.equal(layout.places.size, 500);
  assert.ok(performance.now() - start < 400);
});

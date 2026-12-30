import test from "node:test";
import assert from "node:assert/strict";
import { GRAPH_CARD_HEIGHT as H, GRAPH_CARD_WIDTH as W, defaultGraphPos } from "../src/features/tasks/taskModel.js";
import { routeAround } from "../src/features/tasks/graphRoutes.js";

const grid = (count) => new Map(Array.from({ length: count }, (_, i) => [String(i), defaultGraphPos(i)]));
const link = (from, to) => ({ id: `${from}-${to}`, from: String(from), to: String(to) });
const points = (d) => [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
/** The cards a line made of straight pieces runs behind. */
const behind = (d, places) => {
  const way = points(d);
  return [...places].filter(([, box]) => way.slice(1).some((to, i) => {
    const from = way[i];
    return Array.from({ length: 41 }, (_, step) => step / 40).some((t) => {
      const x = from.x + (to.x - from.x) * t, y = from.y + (to.y - from.y) * t;
      return x > box.x + 1 && x < box.x + W - 1 && y > box.y + 1 && y < box.y + H - 1;
    });
  })).map(([id]) => id);
};

test("a line with nothing in its way keeps its curve", () => {
  assert.equal(routeAround([link(0, 1)], grid(8)).size, 0);
});

test("a line goes around the cards between, forwards and backwards", () => {
  const places = grid(8);
  for (const edge of [link(0, 3), link(0, 2), link(3, 6), link(5, 0), link(3, 0), link(7, 1), link(4, 3)]) {
    const d = routeAround([edge], places).get(edge.id);
    assert.ok(d, `${edge.id} goes around`);
    assert.deepEqual(behind(d, places), [], edge.id);
    const end = points(d).at(-1), to = places.get(edge.to);
    assert.deepEqual(end, { x: to.x - 9, y: to.y + H / 2 }, "it still ends at its card");
  }
});

test("two lines that go around do not run on top of each other", () => {
  const places = grid(8);
  const routes = routeAround([link(0, 3), link(1, 3), link(0, 2), link(4, 7), link(5, 7)], places);
  assert.equal(routes.size, 5);
  // The long straight pieces of each line: which way, where, from and to.
  const pieces = [...routes].flatMap(([id, d]) => { const way = points(d); return way.slice(1).flatMap((to, i) => {
    const from = way[i], upright = from.x === to.x;
    const [low, high] = (upright ? [from.y, to.y] : [from.x, to.x]).sort((a, b) => a - b);
    return (upright || from.y === to.y) && high - low > 20 ? [{ id, upright, at: upright ? to.x : to.y, low, high }] : [];
  }); });
  for (const one of pieces) for (const other of pieces) {
    if (one.id === other.id || one.upright !== other.upright) continue;
    assert.ok(Math.abs(one.at - other.at) >= 5 || one.low >= other.high || one.high <= other.low, `${one.id} and ${other.id}`);
  }
});

test("cards piled on each other do not break it, and a big graph is quick", () => {
  const pile = new Map([["0", { x: 0, y: 0 }], ["1", { x: 60, y: 5 }], ["2", { x: 230, y: 0 }]]);
  assert.doesNotThrow(() => routeAround([link(0, 2), link(2, 0)], pile));
  const start = performance.now();
  routeAround(Array.from({ length: 80 }, (_, i) => link(i, (i * 7 + 3) % 100)), grid(100));
  assert.ok(performance.now() - start < 400);
});

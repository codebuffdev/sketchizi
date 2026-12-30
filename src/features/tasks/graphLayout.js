// Where each card of the Graph stands. Nobody places cards by hand: linked tasks run from left to right in the order they
// have to be done and on in the next row like words, one chain below the other, and tasks without a link stand together underneath. Pure: no DOM.
import { groupByDay } from "./dayModel.js";
import { GRAPH_CARD_HEIGHT, GRAPH_CARD_WIDTH } from "./taskModel.js";

const MOST_CARD_WIDTH = 260;
const COLUMN_GAP = 64;      // room for a line to turn (graphRoutes.js)
const NARROW = { card: 160, gap: 48 };   // for a chain that just fits then
const ROW_GAP = 28;
const CHAIN_GAP = 44;
const HEADING = 40;
const EDGE = 10;            // the dots stick out of the cards
const TURN = 16;            // and a line to the next row turns beside them: on a full page in its margin, else inside
const FULL_PAGE = 1080;

/**
 * @param {object[]} tasks the tasks on show
 * @param {{from: string, to: string}[]} edges
 * @param {number} width room on the page
 * @returns {{ places: Map<string, {x: number, y: number}>, cardWidth: number, width: number, height: number, looseTop: number | null, looseCount: number }}
 *   `places` in reading order; `looseTop` is where the heading of the tasks without a link stands
 */
export function layoutGraph(tasks, edges, width, now = Date.now()) {
  const byDay = groupByDay(tasks, now).flatMap((group) => group.tasks);
  const order = [...byDay, ...tasks.filter((task) => task.status === "DONE")];
  const rank = new Map(order.map((task, index) => [task.id, index]));
  const next = new Map(order.map((task) => [task.id, []])), before = new Map(order.map((task) => [task.id, []]));
  for (const { from, to } of edges) {
    if (!rank.has(from) || !rank.has(to)) continue;
    next.get(from).push(to);
    before.get(to).push(from);
  }

  // The column of a task: one after the last thing it waits for.
  const depths = new Map();
  const depthOf = (id, seen = new Set()) => {
    if (depths.has(id)) return depths.get(id);
    if (seen.has(id)) return 0;
    seen.add(id);
    const depth = Math.max(-1, ...before.get(id).map((other) => depthOf(other, seen))) + 1;
    depths.set(id, depth);
    return depth;
  };
  order.forEach(({ id }) => depthOf(id));

  const room = (edge) => Math.max(GRAPH_CARD_WIDTH, width - 2 * edge);
  const fitting = (card, space, edge = EDGE) => Math.max(1, Math.floor((room(edge) + space) / (card + space)));
  const longest = Math.max(0, ...depths.values()) + 1;
  const edge = width < FULL_PAGE && longest > Math.max(fitting(GRAPH_CARD_WIDTH, COLUMN_GAP), fitting(NARROW.card, NARROW.gap)) ? EDGE + TURN : EDGE;
  const inner = room(edge);
  const wide = fitting(GRAPH_CARD_WIDTH, COLUMN_GAP, edge);
  const columns = longest > wide && longest <= fitting(NARROW.card, NARROW.gap, edge) ? longest : wide;
  const gap = columns > wide ? NARROW.gap : COLUMN_GAP;
  const cardWidth = Math.floor(Math.min(MOST_CARD_WIDTH, (inner - (columns - 1) * gap) / columns));
  const xOf = (column) => edge + column * (cardWidth + gap);
  const yOf = (row) => row * (GRAPH_CARD_HEIGHT + ROW_GAP);

  const places = new Map();
  let top = EDGE + ROW_GAP / 2, right = 0;
  const loose = [];
  const chained = new Set();
  for (const { id } of order) {               // chains come in the order of their most urgent task
    if (chained.has(id)) continue;
    if (!next.get(id).length && !before.get(id).length) { loose.push(id); continue; }
    const chain = [id];
    chained.add(id);
    for (const one of chain) for (const other of [...next.get(one), ...before.get(one)]) if (!chained.has(other)) { chained.add(other); chain.push(other); }
    chain.sort((a, b) => rank.get(a) - rank.get(b));

    // Each task hangs on one it waits for in the column before; the first that follows stays on its row.
    const followers = new Map(chain.map((one) => [one, []]));
    for (const one of chain) {
      const parent = before.get(one).filter((other) => depths.get(other) === depths.get(one) - 1).sort((a, b) => rank.get(a) - rank.get(b))[0];
      if (parent) followers.get(parent).push(one);
    }
    let rows = 0;
    const rowOf = new Map();
    const place = (one, row) => {
      rowOf.set(one, row);
      rows = Math.max(rows, row + 1);
      followers.get(one).forEach((follower, index) => place(follower, index ? rows : row));
    };
    chain.filter((one) => !depths.get(one)).forEach((one) => place(one, rows));
    chain.filter((one) => !rowOf.has(one)).forEach((one) => { followers.set(one, []); place(one, rows); }); // linked in a circle

    // What does not fit beside each other goes on below, from the left again.
    const bandOf = (one) => Math.floor(depths.get(one) / columns);
    const lines = [...new Set([...rowOf].map(([one, row]) => bandOf(one) * chain.length + row))].sort((a, b) => a - b);
    for (const [one, row] of rowOf) {
      const x = xOf(depths.get(one) % columns);
      places.set(one, { x, y: top + yOf(lines.indexOf(bandOf(one) * chain.length + row)) });
      right = Math.max(right, x + cardWidth);
    }
    top += yOf(lines.length) - ROW_GAP + CHAIN_GAP;
  }

  let looseTop = null;
  if (loose.length) {
    if (places.size) { looseTop = top; top += HEADING; }
    loose.forEach((id, index) => places.set(id, { x: xOf(index % columns), y: top + yOf(Math.floor(index / columns)) }));
    right = Math.max(right, xOf(Math.min(loose.length, columns) - 1) + cardWidth);
    top += yOf(Math.ceil(loose.length / columns));
  }
  return { places, cardWidth, width: right + edge, height: Math.ceil(top + ROW_GAP), looseTop, looseCount: loose.length };
}

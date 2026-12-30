import { GRAPH_CARD_HEIGHT, GRAPH_CARD_WIDTH } from "./taskModel.js";

/** A line stops this far before its card, so the tip of its arrow shows beside the port. */
export const ARROW_GAP = 9;
const CLEAR = 4;                        // the least space between a line and a card it passes
const OUT = [14, 20, 9, 34, 60];        // how far a line may leave a card before it turns
const IN = [18, 23, 34, 60];            // and how far before the next card it turns back
const LANES = [10, 18, 26];             // how far above or below a card it may run
const MOST_LANES = 60;

const inside = (box, x, y) => x > box.x - CLEAR && x < box.right + CLEAR && y > box.y - CLEAR && y < box.y + GRAPH_CARD_HEIGHT + CLEAR;
const free = (boxes, x1, y1, x2, y2) => !boxes.some((box) => Math.max(x1, x2) > box.x - CLEAR && Math.min(x1, x2) < box.right + CLEAR
  && Math.max(y1, y2) > box.y - CLEAR && Math.min(y1, y2) < box.y + GRAPH_CARD_HEIGHT + CLEAR);

/** Whether the usual curve (bezierPath) would pass behind a card. */
function curveHits(boxes, a, b) {
  const bend = Math.max(48, Math.abs(b.x - a.x) / 2);
  for (let step = 1; step < 32; step += 1) {
    const t = step / 32, u = 1 - t;
    const x = u ** 3 * a.x + 3 * u * u * t * (a.x + bend) + 3 * u * t * t * (b.x - bend) + t ** 3 * b.x;
    const y = u ** 3 * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t ** 3 * b.y;
    if (boxes.some((box) => inside(box, x, y))) return true;
  }
  return false;
}

/** Straight pieces with round corners. */
function roundedPath(points) {
  const way = points.filter((point, i) => !i || point.x !== points[i - 1].x || point.y !== points[i - 1].y);
  let d = `M ${way[0].x} ${way[0].y}`;
  for (let i = 1; i < way.length - 1; i += 1) {
    const [before, at, after] = [way[i - 1], way[i], way[i + 1]];
    const toward = (point) => {
      const length = Math.hypot(point.x - at.x, point.y - at.y), r = Math.min(8, length / 2);
      return `${at.x + (point.x - at.x) * r / length} ${at.y + (point.y - at.y) * r / length}`;
    };
    d += ` L ${toward(before)} Q ${at.x} ${at.y} ${toward(after)}`;
  }
  return `${d} L ${way.at(-1).x} ${way.at(-1).y}`;
}

/**
 * The lines that have to go around cards, by edge id. The others keep the usual curve and are not in the map.
 * @param {{id: string, from: string, to: string}[]} edges
 * @param {Map<string, {x: number, y: number}>} places the top left corner of each card on show
 * @param {number} [cardWidth]
 */
export function routeAround(edges, places, cardWidth = GRAPH_CARD_WIDTH) {
  const byId = new Map([...places].map(([id, { x, y }]) => [id, { x, y, right: x + cardWidth }]));
  const boxes = [...byId.values()];
  const routes = new Map();
  const used = [];                      // the long pieces so far: two lines on top of each other cannot be told apart
  const shares = (piece) => used.some((other) => other.upright === piece.upright && Math.abs(other.at - piece.at) < 5 && other.from < piece.to && other.to > piece.from);
  const piece = (upright, at, from, to) => ({ upright, at, from: Math.min(from, to), to: Math.max(from, to) });

  for (const edge of edges) {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    if (!from || !to) continue;
    const a = { x: from.right, y: from.y + GRAPH_CARD_HEIGHT / 2 };
    const b = { x: to.x - ARROW_GAP, y: to.y + GRAPH_CARD_HEIGHT / 2 };
    const others = boxes.filter((box) => box !== from && box !== to);
    // Its own two cards count only when the line would have to turn back across them.
    if (!curveHits(b.x > a.x ? others : boxes, a, b)) continue;

    const lanes = [a.y, b.y, ...boxes.flatMap((box) => LANES.flatMap((gap) => [box.y - gap, box.y + GRAPH_CARD_HEIGHT + gap]))]
      .map((y) => ({ y, cost: Math.abs(y - a.y) + Math.abs(y - b.y) })).sort((one, two) => one.cost - two.cost).slice(0, MOST_LANES);
    const outs = OUT.map((gap) => a.x + gap).filter((x) => free(others, a.x, a.y, x, a.y));
    // Back to the left, to the next row: the arrow needs a straight piece to be seen whole.
    const ins = (b.x > a.x ? IN : [26, 20, 32, ...IN]).map((gap) => to.x - gap).filter((x) => free(others, x, b.y, b.x, b.y));
    let best = null;
    search: for (const { y } of lanes) {
      const down = outs.filter((x) => free(y === a.y ? others.concat(to) : boxes, x, a.y, x, y));
      const back = down.length ? ins.filter((x) => free(boxes, x, y, x, b.y)) : [];
      const beside = back.length ? boxes.filter((box) => !free([box], -Infinity, y, Infinity, y)) : [];
      for (const x1 of down) {
        for (const x2 of back) {
          if (!free(beside, x1, y, x2, y)) continue;
          const pieces = [piece(true, x1, a.y, y), piece(false, y, x1, x2), piece(true, x2, y, b.y)].filter((one) => one.to > one.from);
          const route = { pieces, d: roundedPath([a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]) };
          best ||= route;
          if (!pieces.some(shares)) { best = route; break search; }
        }
      }
    }
    if (!best) continue;                // cards piled on each other leave no way round
    used.push(...best.pieces);
    routes.set(edge.id, best.d);
  }
  return routes;
}

// Where the cards of a generated diagram go, and the way each arrow takes between them. Pure: no DOM, no canvas.
//
// Cards stand in columns, left to right along the traffic. Boxes (a namespace, a project) are stacked; one box can stand
// at the side. A card that only serves one other card hangs under it, and cards without any connection can stand in rows
// below the rest. Arrows run at right angles through the gaps between
// the columns, and go around cards in columns that they pass.

export const CARD_WIDTH = 264;
export const BOX_PADDING = 36;
/** How far the canvas takes an arrow away from a card before it turns, when it routes one again after a move. */
const TURN = 42;
export const HANG_INDENT = 56;
const LOOSE_HEADING = 40;
const GUTTER = 116;
const ROW_GAP = 34;
const HANG_GAP = 16;
const BOX_GAP = 56;

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Tops for blocks in this order, each as near to its wish as possible without touching the one before. */
function settle(blocks, wishes, rowGap) {
  const down = [];
  blocks.forEach((block, i) => down.push(i ? Math.max(wishes[i], down[i - 1] + blocks[i - 1].height + rowGap) : wishes[i]));
  const up = [];
  for (let i = blocks.length - 1; i >= 0; i -= 1) up[i] = i === blocks.length - 1 ? wishes[i] : Math.min(wishes[i], up[i + 1] - blocks[i].height - rowGap);
  return down.map((top, i) => (top + up[i]) / 2);
}

/** The middle of each row, measured from the top of the first one, or null when a card has none. A row is as high as its tallest card. */
function rowCentres(blocks, rowGap) {
  if (!blocks.length || blocks.some(({ card }) => card.row === undefined)) return null;
  const centres = [];
  let y = 0;
  for (let row = 0; row <= Math.ceil(Math.max(...blocks.map(({ card }) => card.row))); row += 1) {
    const height = Math.max(0, ...blocks.filter(({ card }) => card.row === row).map((block) => block.height));
    centres.push(y + height / 2);
    y += height + rowGap;
  }
  return (row) => (centres[Math.floor(row)] + centres[Math.ceil(row)]) / 2;
}

/**
 * `boxes`: [{ id, header, side, cards: [{ id, column, height, under, width, loose, corner }] }]. A column is as wide as its
 * widest card asks for. `loose` cards go in rows below the others; `corner` cards beside the box's title when there is room,
 * else in their column. `links`: [{ from, to, fromAt, toAt }] between card ids; the arrow leaves and arrives in the middle of
 * the card's side, or `fromAt` and `toAt` pixels below its top.
 * Returns `{ cards: Map id → { x, y, width, height, column, under }, boxes: Map id → rect, columns: [x], loose: Map id → top of those rows, paths: [points] }`,
 * with one path per link, null when one of its cards is missing. `grow`: Map id → { height, width } keeps that much free at the
 * foot of a card and makes it at least that wide; the height given back is the one without it. `cardWidth` is the least width of a
 * column, `gutter` the room between two and `rowGap` the room between cards in one. With a `row` on
 * every card they stand on shared lines instead, the same in all boxes; 0.5 is halfway between the first two.
 */
export function layoutDiagram(given, links, { left = 0, top = 0, grow = null, cardWidth = CARD_WIDTH, gutter = GUTTER, rowGap = ROW_GAP } = {}) {
  const boxes = grow?.size ? given.map((box) => ({ ...box, cards: box.cards.map((card) => (grow.has(card.id) ? { ...card, height: card.height + grow.get(card.id).height, width: Math.max(card.width || 0, grow.get(card.id).width) } : card)) })) : given;
  // Columns nobody uses take no room. The box at the side comes after all others.
  const hangs = (box, card) => box.cards.some((other) => other.id === card.under && !box.cards.some((third) => third.id === other.under));
  const placed = (box) => box.cards.filter((card) => !card.loose && !card.corner && !hangs(box, card));
  const across = (box) => Math.ceil(Math.sqrt(box.cards.filter((card) => card.loose).length)); // about as many as down
  const titleHolds = (box, own) => box.cards.filter((card) => card.corner).length < Math.max(new Set(own).size, across(box));
  const mainColumns = [...new Set(boxes.filter((box) => !box.side).flatMap((box) => {
    const own = placed(box).map((card) => card.column);
    return titleHolds(box, own) ? own : [...own, ...box.cards.filter((card) => card.corner).map((card) => card.column)];
  }))].sort((a, b) => a - b);
  const sideColumns = [...new Set(boxes.filter((box) => box.side).flatMap((box) => box.cards.map((card) => card.column)))].sort((a, b) => a - b);
  const indexOf = (box, column) => (box.side ? mainColumns.length + sideColumns.indexOf(column) : mainColumns.indexOf(column));
  // Where the cards outside the columns' own order go: rows as wide as the box.
  const corners = new Map();
  const rows = new Map();
  boxes.filter((box) => !box.side).forEach((box) => {
    const own = placed(box).map((card) => mainColumns.indexOf(card.column));
    const corner = box.cards.filter((card) => card.corner);
    const inTitle = titleHolds(box, own);
    if (!inTitle) own.push(...corner.map((card) => mainColumns.indexOf(card.column)));
    const first = own.length ? Math.min(...own) : 0;
    const wide = Math.max(own.length ? Math.max(...own) - first + 1 : 0, across(box));
    if (inTitle) corner.forEach((card, i) => corners.set(card.id, first + wide - corner.length + i));
    box.cards.filter((card) => card.loose).forEach((card, i) => rows.set(card.id, { column: first + (i % wide), row: Math.floor(i / wide) }));
  });
  while (mainColumns.length < Math.max(0, ...[...rows.values()].map((spot) => spot.column + 1), ...[...corners.values()].map((column) => column + 1))) mainColumns.push(Infinity);
  const columnOf = (box, card) => rows.get(card.id)?.column ?? corners.get(card.id) ?? indexOf(box, card.column);
  const count = mainColumns.length + sideColumns.length;
  const widths = Array(count).fill(cardWidth);
  boxes.forEach((box) => box.cards.forEach((card) => {
    const parent = box.cards.find((other) => other.id === card.under);
    const c = columnOf(box, parent || card);
    widths[c] = Math.max(widths[c], (card.width || 0) + (parent ? HANG_INDENT : 0));
  }));
  const columns = [];
  for (let c = 0; c < count; c += 1) {
    const extra = c === mainColumns.length && mainColumns.length ? BOX_PADDING * 2 : 0;
    columns.push(c ? columns[c - 1] + widths[c - 1] + gutter + extra : left + BOX_PADDING);
  }

  const blocks = new Map(); // a card with the ones hanging under it
  const owner = new Map();
  boxes.forEach((box) => {
    const ids = new Set(box.cards.map((card) => card.id));
    box.cards.filter((card) => !ids.has(card.under) && !rows.has(card.id) && !corners.has(card.id)).forEach((card) => blocks.set(card.id, { card, box, column: indexOf(box, card.column), hanging: [], height: card.height }));
    box.cards.filter((card) => ids.has(card.under)).forEach((card) => {
      const block = blocks.get(card.under);
      if (!block) { blocks.set(card.id, { card, box, column: indexOf(box, card.column), hanging: [], height: card.height }); return; }
      block.hanging.push(card);
      block.height += HANG_GAP + card.height;
      owner.set(card.id, card.under);
    });
  });
  const rowCentre = rowCentres([...blocks.values()], rowGap);
  const near = new Map([...blocks.keys()].map((id) => [id, []]));
  links.forEach(({ from, to }) => {
    const [a, b] = [owner.get(from) || from, owner.get(to) || to];
    if (a === b || !blocks.has(a) || !blocks.has(b) || blocks.get(a).column === blocks.get(b).column) return;
    near.get(a).push(b);
    near.get(b).push(a);
  });

  /** Cards that stand almost level with one they are connected to move those few pixels, so that the arrow between them is straight. */
  const level = (mine, contentTop) => mine.forEach((block) => {
    const id = block.card.id;
    const offsets = near.get(id).filter((other) => blocks.get(other).box === block.box).map((other) => centre(other) - centre(id));
    const shift = offsets.filter((offset) => Math.abs(offset) < 14).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
    if (!shift || Math.abs(shift) < 1) return;
    const top = tops.get(id) + shift;
    const free = mine.every((other) => other === block || other.column !== block.column || top + block.height + rowGap - 14 <= tops.get(other.card.id) || tops.get(other.card.id) + other.height + rowGap - 14 <= top);
    if (free && top >= contentTop) tops.set(id, top);
  });

  const boxRects = new Map();
  const looseTops = new Map();
  const outside = new Map(); // the rectangles of loose and corner cards
  const tops = new Map();
  const centre = (id) => tops.get(id) + blocks.get(id).card.height / 2;
  let nextTop = top;
  [...boxes].sort((a, b) => Number(Boolean(a.side)) - Number(Boolean(b.side))).forEach((box) => {
    const mine = [...blocks.values()].filter((block) => block.box === box);
    const lanes = columns.map((_, c) => mine.filter((block) => block.column === c));
    // Order: a few sweeps that move each card towards the cards it is connected to.
    const place = new Map();
    const number = () => lanes.forEach((lane) => lane.forEach((block, i) => place.set(block.card.id, (i + 0.5) / lane.length)));
    number();
    for (let sweep = 0; sweep < 8; sweep += 1) {
      const order = sweep % 2 ? [...lanes.keys()].reverse() : [...lanes.keys()];
      order.forEach((c) => {
        const score = new Map(lanes[c].map((block) => {
          const around = near.get(block.card.id).filter((id) => place.has(id));
          return [block, around.length ? mean(around.map((id) => place.get(id))) : place.get(block.card.id)];
        }));
        lanes[c].sort((a, b) => score.get(a) - score.get(b));
        number();
      });
    }
    // Heights: the tallest column stands first, the others line up with it from the inside out.
    const tall = (lane) => lane.reduce((sum, block) => sum + block.height + rowGap, 0);
    const start = box.side ? top : nextTop;
    const contentTop = start + box.header;
    const used = [...lanes.keys()].filter((c) => lanes[c].length);
    const anchor = used.reduce((best, c) => (best === undefined || tall(lanes[c]) > tall(lanes[best]) ? c : best), undefined);
    used.sort((a, b) => Math.abs(a - anchor) - Math.abs(b - anchor)).forEach((c) => {
      let y = contentTop;
      const fallback = lanes[c].map((block) => { const own = y; y += block.height + rowGap; return own; });
      const wishes = lanes[c].map((block, i) => {
        // Boxes stand below each other, so a card cannot line up with one in another box; only the side box can.
        const around = near.get(block.card.id).filter((id) => tops.has(id) && (box.side || blocks.get(id).box === box));
        return (c === anchor && !box.side) || !around.length ? fallback[i] : mean(around.map(centre)) - block.card.height / 2;
      });
      // A card without connections must not push its neighbours apart: it wishes to be right after the one before.
      settle(lanes[c], wishes, rowGap).forEach((value, i) => tops.set(lanes[c][i].card.id, value));
    });
    if (rowCentre) mine.forEach((block) => tops.set(block.card.id, top + box.header + rowCentre(block.card.row) - block.card.height / 2));
    const lift = mine.length && !rowCentre ? contentTop - Math.min(...mine.map((block) => tops.get(block.card.id))) : 0;
    if (!box.side || lift > 0) mine.forEach((block) => tops.set(block.card.id, tops.get(block.card.id) + lift));
    if (!box.side && !rowCentre) level(mine, contentTop);
    const boxTop = box.side && mine.length ? Math.min(...mine.map((block) => tops.get(block.card.id))) - box.header : start;
    let end = Math.max(contentTop, ...mine.map((block) => tops.get(block.card.id) + block.height));
    const loose = box.cards.filter((card) => rows.has(card.id));
    if (loose.length) {
      if (mine.length) end += rowGap + LOOSE_HEADING;
      looseTops.set(box.id, end);
      for (let row = 0; loose.some((card) => rows.get(card.id).row === row); row += 1) {
        const line = loose.filter((card) => rows.get(card.id).row === row);
        if (row) end += rowGap;
        line.forEach((card) => { const c = rows.get(card.id).column; outside.set(card.id, { x: columns[c], y: end, width: widths[c], height: card.height, column: c, under: null, loose: true }); });
        end += Math.max(...line.map((card) => card.height));
        used.push(...line.map((card) => rows.get(card.id).column));
      }
    }
    box.cards.filter((card) => corners.has(card.id)).forEach((card) => {
      const c = corners.get(card.id);
      outside.set(card.id, { x: columns[c], y: boxTop + 18, width: widths[c], height: card.height, column: c, under: null, corner: true });
    });
    const bottom = end + BOX_PADDING;
    const x = used.length ? columns[Math.min(...used)] - BOX_PADDING : left;
    const right = used.length ? columns[Math.max(...used)] + widths[Math.max(...used)] + BOX_PADDING : left + cardWidth + BOX_PADDING * 2;
    boxRects.set(box.id, { x, y: boxTop, width: right - x, height: bottom - boxTop });
    if (!box.side) nextTop = bottom + BOX_GAP;
  });

  const cards = new Map();
  blocks.forEach((block, id) => {
    let y = tops.get(id);
    cards.set(id, { x: columns[block.column], y, width: widths[block.column], height: block.card.height, column: block.column, under: null });
    y += block.card.height;
    block.hanging.forEach((card) => {
      y += HANG_GAP;
      cards.set(card.id, { x: columns[block.column] + HANG_INDENT, y, width: widths[block.column] - HANG_INDENT, height: card.height, column: block.column, under: id });
      y += card.height;
    });
  });
  outside.forEach((rect, id) => cards.set(id, rect));
  const paths = routeLinks(cards, columns, widths, links);
  grow?.forEach(({ height }, id) => { if (cards.has(id)) cards.get(id).height -= height; });
  return { cards, boxes: boxRects, columns, loose: looseTops, paths };
}

function routeLinks(cards, columns, widths, links) {
  const middle = (card) => card.y + card.height / 2;
  const inColumn = columns.map((_, c) => [...cards.values()].filter((card) => card.column === c && !card.corner));
  // Each gap between columns has lanes: one for each card whose arrows start there, and for each that long ones end at.
  const gaps = columns.map(() => new Map());
  const lane = (gap, key, from, to) => {
    const lanes = gaps[gap];
    if (!lanes.has(key)) lanes.set(key, { from: [], to: [] });
    lanes.get(key).from.push(from);
    lanes.get(key).to.push(to);
    return { gap, key };
  };
  const channels = [];
  const freeRow = (between, wish, key) => {
    const taken = between.flatMap((c) => inColumn[c].map((card) => [card.y - 14, card.y + card.height + 14]));
    const free = (y) => taken.every(([a, b]) => y <= a || y >= b)
      && channels.every((row) => row.key === key || Math.abs(row.y - y) >= 8 || !row.between.some((c) => between.includes(c)));
    for (let step = 0; step < 4000; step += 2) {
      for (const y of [wish - step, wish + step]) if (free(y)) { channels.push({ y, between, key }); return y; }
    }
    return wish;
  };

  const arriving = new Map();
  links.forEach(({ to }) => arriving.set(to, (arriving.get(to) || 0) + 1));
  const plans = links.map(({ from, to, fromAt, toAt }) => {
    const [a, b] = [cards.get(from), cards.get(to)];
    if (!a || !b || a === b) return null;
    if (a.under === to || b.under === from) return { hang: true, a, b, up: a.under === to };
    const [sy, ty] = [fromAt === undefined ? middle(a) : a.y + fromAt, toAt === undefined ? middle(b) : b.y + toAt];
    const start = fromAt === undefined ? from : `${from}@${fromAt}`;
    if (a.column === b.column) return { a, b, sy, ty, first: lane(a.column, `${start}>`, sy, ty), exit: 1, enter: 1 };
    const forward = b.column > a.column;
    const step = forward ? 1 : -1;
    const firstGap = forward ? a.column : a.column - 1;
    const lastGap = forward ? b.column - 1 : b.column;
    if (firstGap === lastGap) {
      if (Math.abs(sy - ty) < (arriving.get(to) > 1 ? 1 : 14)) return { a, b, sy, ty: sy, exit: step, enter: -step };
      return { a, b, sy, ty, first: lane(firstGap, `${start}${step}`, sy, ty), exit: step, enter: -step };
    }
    const between = [];
    for (let c = a.column + step; c !== b.column; c += step) between.push(c);
    const row = freeRow(between, ty, to);
    return {
      a, b, sy, ty, row, exit: step, enter: -step,
      first: Math.abs(row - sy) < 2 ? null : lane(firstGap, `${start}${step}`, sy, row),
      last: Math.abs(row - ty) < 2 ? null : lane(lastGap, `>${to}${step}`, row, ty),
    };
  });

  // Upper lanes that go down stand further right, so that they do not cross the ones below them.
  gaps.forEach((lanes, c) => {
    const start = columns[c] + widths[c];
    const width = c + 1 < columns.length ? columns[c + 1] - start : BOX_PADDING;
    const list = [...lanes.values()].map((item) => ({ item, from: mean(item.from), down: mean(item.to) >= mean(item.from) }));
    list.sort((p, q) => Number(q.down) - Number(p.down) || (p.down ? q.from - p.from : p.from - q.from));
    const spread = Math.min(16, (width - 28) / Math.max(1, list.length));
    list.forEach(({ item }, i) => { item.x = start + width / 2 + (i - (list.length - 1) / 2) * spread; });
  });
  const both = new Set(plans.filter((plan) => plan?.hang && plan.up).map((plan) => plan.b));
  const laneX = (ref) => gaps[ref.gap].get(ref.key).x;
  return plans.map((plan) => {
    if (!plan) return null;
    const { a, b } = plan;
    if (plan.hang) {
      const [child, parent] = plan.up ? [a, b] : [b, a];
      // Where the canvas itself would turn, so that moving a card does not bend it. Side by side when they go both ways.
      const x = child.x - (!plan.up && both.has(parent) ? TURN - 12 : TURN);
      const points = [[child.x, middle(child)], [x, middle(child)], [x, parent.y + parent.height]];
      return plan.up ? points : points.reverse();
    }
    const startX = plan.exit > 0 ? a.x + a.width : a.x;
    const endX = plan.enter > 0 ? b.x + b.width : b.x;
    const points = [[startX, plan.sy]];
    if (plan.first) points.push([laneX(plan.first), plan.sy], [laneX(plan.first), plan.row ?? plan.ty]);
    if (plan.last) points.push([laneX(plan.last), plan.row], [laneX(plan.last), plan.ty]);
    points.push([endX, plan.row !== undefined && !plan.last ? plan.row : plan.ty]);
    return points;
  });
}

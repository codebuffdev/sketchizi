// The drawing of a list of links: one card for each name, from left to right. A name with a question mark is a decision.
import { layoutDiagram } from "../devops/diagramLayout.js";
import { DIAGRAM_FONT, INK, MUTED, TONES, arrowPart, cardPart, measureText } from "../devops/diagramParts.js";

const SIZE = 20, NARROW = 150, WIDE = 240;

/** The column of each name: one after the furthest thing that leads to it. Links that run back to an earlier step do not count. */
export function columnsOf(links) {
  const names = [...new Set(links.flatMap(({ from, to }) => [from, to]))];
  const next = new Map(names.map((name) => [name, links.filter((link) => link.from === name).map((link) => link.to)]));
  const state = new Map();
  const order = [], back = new Set();
  const visit = (name) => {
    state.set(name, "open");
    for (const to of next.get(name)) {
      if (state.get(to) === "open") back.add(`${name}\n${to}`);
      else if (!state.has(to)) visit(to);
    }
    state.set(name, "done");
    order.unshift(name);
  };
  // Beginnings first; what is left after them only goes round in circles.
  const starts = names.filter((name) => !links.some((link) => link.to === name));
  [...starts, ...names].forEach((name) => { if (!state.has(name)) visit(name); });
  const column = new Map(names.map((name) => [name, 0]));
  for (const name of order) for (const to of next.get(name)) if (!back.has(`${name}\n${to}`)) column.set(to, Math.max(column.get(to), column.get(name) + 1));
  return column;
}

/** `{ skeleton, ties, icons }`, as the studios' scenes give them. */
export function buildLinksScene(links, { newId = () => Math.random().toString(36).slice(2, 13), measure = measureText } = {}) {
  const run = newId();
  const column = columnsOf(links);
  const ids = new Map([...column.keys()].map((name, index) => [name, `ai-${run}-${index}`]));
  const cards = [...column].map(([name, at]) => {
    const asks = /\?$/.test(name);
    const width = Math.min(WIDE, Math.max(NARROW, measure(name, SIZE) + 44)) * (asks ? 1.25 : 1);
    const lines = Math.ceil(measure(name, SIZE) / (WIDE - 44));
    return { id: name, name, asks, column: at, width: Math.round(width), height: Math.round((44 + lines * 26) * (asks ? 1.7 : 1)) };
  });
  const plan = layoutDiagram([{ id: "all", header: 0, cards }], links, { left: 0, top: 0, cardWidth: NARROW, gutter: links.some((link) => link.label) ? 150 : 110 });
  const toneOf = (card) => (card.asks ? "config" : card.column === 0 ? "entry" : links.some((link) => link.from === card.name) ? "workload" : "storage");
  const skeleton = [], ties = [];
  // A way back runs below everything, or it would lie on the way there.
  const lowest = Math.max(...cards.map((card) => { const { y, height } = plan.cards.get(card.id); return y + height; }));
  let backs = 0;
  const around = (link) => {
    const [a, b] = [plan.cards.get(link.from), plan.cards.get(link.to)];
    const [low, shift] = [lowest + 46 + backs * 30, backs * 14];
    backs += 1;
    const [ax, bx] = [a.x + a.width / 2 + shift, b.x + b.width / 2 + shift];
    return [[ax, a.y + a.height], [ax, low], [bx, low], [bx, b.y + b.height]];
  };
  links.forEach((link, index) => {
    if (!plan.paths[index]) return;
    const path = column.get(link.from) > column.get(link.to) ? around(link) : plan.paths[index];
    const id = `ai-${run}-arrow-${index}`;
    const tone = toneOf(cards.find((card) => card.id === link.from));
    skeleton.push({ ...arrowPart(id, path, TONES[tone][0]), ...(link.label ? { label: { text: link.label, fontSize: 15, fontFamily: DIAGRAM_FONT, strokeColor: MUTED } } : {}) });
    ties.push({ id, from: ids.get(link.from), to: ids.get(link.to) });
  });
  cards.forEach((card) => {
    const { x, y, width, height } = plan.cards.get(card.id);
    skeleton.push(cardPart({ x, y, width, height }, toneOf(card), {
      id: ids.get(card.id), ...(card.asks ? { type: "diamond" } : {}),
      label: { text: card.name, fontSize: SIZE, fontFamily: DIAGRAM_FONT, strokeColor: INK },
    }));
  });
  return { skeleton, ties, icons: [] };
}

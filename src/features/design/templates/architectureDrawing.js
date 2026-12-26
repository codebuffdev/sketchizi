// A system as boxes of cards with arrows along the traffic, for the templates. Pure: no DOM, no canvas.
import { BOX_PADDING, layoutDiagram } from "../../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, measureText, textPart } from "../../devops/diagramParts.js";
import { productIcon } from "../../devops/productIcons.js";

const GLYPHS = {
  user: `<circle cx="12" cy="9" r="3"/><path d="M6 18.500c.6-3.200 3-4.700 6-4.700s5.400 1.500 6 4.700"/>`,
  globe: `<circle cx="12" cy="12" r="6.500"/><path d="M5.500 12h13M12 5.500c4 4 4 9 0 13M12 5.500c-4 4-4 9 0 13"/>`,
  key: `<circle cx="9" cy="12" r="3"/><path d="M12 12h7M16.500 12v3"/>`,
  film: `<rect x="5.500" y="7" width="13" height="10" rx="2"/><path d="m10.500 9.800 3.800 2.200-3.800 2.200z"/>`,
  bell: `<path d="M7.500 15.500V11a4.500 4.500 0 0 1 9 0v4.500l1.200 1.500H6.300zM10.500 19h3"/>`,
  chat: `<path d="M5.500 7h13v8.500h-7L8 18.500v-3H5.500z"/>`,
  server: `<rect x="6" y="6" width="12" height="5" rx="1.500"/><rect x="6" y="13" width="12" height="5" rx="1.500"/><path d="M8.500 8.500h.01M8.500 15.500h.01"/>`,
  database: `<ellipse cx="12" cy="7.500" rx="5.500" ry="2.200"/><path d="M6.500 7.500v9c0 1.200 2.400 2.200 5.500 2.200s5.500-1 5.500-2.200v-9M6.500 12c0 1.200 2.400 2.200 5.500 2.200s5.500-1 5.500-2.200"/>`,
  queue: `<rect x="5" y="8" width="3.600" height="8" rx="1"/><rect x="10.200" y="8" width="3.600" height="8" rx="1"/><rect x="15.400" y="8" width="3.600" height="8" rx="1"/>`,
  gear: `<circle cx="12" cy="12" r="2.600"/><path d="M12 5.500v2M12 16.500v2M5.500 12h2M16.500 12h2M7.400 7.400l1.400 1.400M15.200 15.200l1.400 1.400M7.400 16.600l1.400-1.400M15.200 8.800l1.400-1.400"/>`,
  shield: `<path d="M12 5.500 6.800 7.300v4.400c0 3.200 2.200 5.600 5.200 6.800 3-1.200 5.200-3.600 5.200-6.800V7.300z"/><path d="m9.800 12 1.600 1.600 2.900-3.100"/>`,
  stop: `<circle cx="12" cy="12" r="6.200"/><path d="m7.700 7.700 8.600 8.600"/>`,
  file: `<path d="M7.500 5.500h6l3 3v10h-9zM10 11.500h4M10 14.500h4"/>`,
  mail: `<rect x="5.500" y="7.500" width="13" height="9.500" rx="1.500"/><path d="m6 8.500 6 4.500 6-4.500"/>`,
  search: `<circle cx="11" cy="11" r="4.500"/><path d="m14.500 14.500 4 4"/>`,
  chart: `<path d="M6 18.500h12.500M8 16v-3.500M12 16V7.500M16 16v-6"/>`,
  pin: `<path d="M12 18.500c3.200-3.400 4.800-6 4.800-8a4.800 4.800 0 0 0-9.600 0c0 2 1.600 4.600 4.800 8z"/><circle cx="12" cy="10.500" r="1.500"/>`,
  money: `<rect x="5" y="7.500" width="14" height="9.500" rx="1.500"/><path d="M5 10.500h14M8 14.200h3"/>`,
  bed: `<path d="M5.500 7.500v10M5.500 15h13v2.500M18.500 15v-1.500a2.500 2.500 0 0 0-2.500-2.500h-5V15"/><circle cx="8.200" cy="12" r="1.200"/>`,
  spark: `<path d="M12 5.500l1.700 4.800 4.800 1.700-4.800 1.700L12 18.500l-1.700-4.800L5.500 12l4.800-1.700z"/>`,
  split: `<circle cx="7" cy="12" r="1.800"/><circle cx="17" cy="7.500" r="1.800"/><circle cx="17" cy="16.500" r="1.800"/><path d="M8.800 11.300 15.300 8.200M8.800 12.700l6.500 3.100"/>`,
};
const tile = (color, shape) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="24" height="24" rx="5" fill="${color}" stroke="none"/>${shape}</svg>`)}`;
/** The picture for a name: one of the glyphs above, the address of an icon, or a product. */
const pictureOf = (icon, tone) => (GLYPHS[icon] ? tile(TONES[tone][0], GLYPHS[icon]) : icon.startsWith("/") ? icon : productIcon(icon).url);

export const card = (id, column, row, tone, icon, kind, title, ...facts) => ({ id, column, row, tone, icon, kind, title, facts });
/** A system in one box. */
export const system = (title, about, icon, tone, cards, links) => ({ boxes: [{ title, about, icon, tone, cards }], links });

/**
 * `boxes`: [{ title, about, icon, tone, cards }]; `links`: [[from, to, dashed]] between card ids. Gives `{ skeleton, ties, icons }`
 * as the studios' drawings do. A link between cards of one column runs straight up or down, so those two must be neighbours.
 * `run` makes the ids different from those of any other drawing on the canvas.
 */
export function drawArchitecture({ boxes, links }, run, measure = measureText) {
  const icons = new Map();
  const image = (x, y, size, src, extra) => {
    if (!icons.has(src)) icons.set(src, `tpl-icon-${run}-${icons.size}`);
    return { type: "image", x, y, width: size, height: size, fileId: icons.get(src), status: "saved", scale: [1, 1], roughness: 0, ...extra };
  };
  const cards = boxes.flatMap((box) => box.cards);
  const byId = new Map(cards.map((item) => [item.id, item]));
  const idOf = (id) => `tpl-${run}-${id}`;
  const upright = ([from, to]) => byId.get(from).column === byId.get(to).column;
  const sideways = links.filter((link) => !upright(link));
  // An arrow that turns between two cards needs about 40 pixels there; with less, moving a card sends it all the way around.
  const plan = layoutDiagram(boxes.map((box, index) => ({
    id: index, header: 84, side: box.side,
    cards: box.cards.map(({ id, column, row, kind, title, facts }) => ({
      id, column, row, height: 66 + (facts.length ? facts.length * 17.5 + 6 : 0),
      width: Math.ceil(Math.max(measure(title, 20), measure(kind, 14), ...facts.map((fact) => measure(fact, 14)))) + 90,
    })),
  })), sideways.map(([from, to]) => ({ from, to })), { left: 80, top: 80, cardWidth: 190, gutter: 88, rowGap: 56 });
  const pathOf = (link) => {
    if (!upright(link)) return plan.paths[sideways.indexOf(link)];
    const [a, b] = link.map((id) => plan.cards.get(id));
    const x = a.x + a.width / 2;
    return a.y < b.y ? [[x, a.y + a.height], [x, b.y]] : [[x, a.y], [x, b.y + b.height]];
  };

  const skeleton = [];
  boxes.forEach((box, index) => {
    const rect = plan.boxes.get(index);
    skeleton.push(
      boxPart(rect, TONES[box.tone][0]), image(rect.x + BOX_PADDING, rect.y + 24, 40, pictureOf(box.icon, box.tone)),
      textPart(rect.x + 90, rect.y + 16, box.title, 26, INK), textPart(rect.x + 90, rect.y + 48, box.about, 14, MUTED),
    );
  });
  const ties = links.map((link, index) => {
    const [from, to, dashed] = link;
    const id = idOf(`arrow-${index}`);
    skeleton.push(arrowPart(id, pathOf(link), TONES[byId.get(from).tone][0], { dashed: Boolean(dashed) }));
    return { id, from: idOf(from), to: idOf(to) };
  });
  cards.forEach(({ id, tone, icon, kind, title, facts }) => {
    const rect = plan.cards.get(id);
    const groupIds = [`${idOf(id)}-group`];
    const x = rect.x + 72;
    skeleton.push(
      cardPart(rect, tone, { id: idOf(id), groupIds }), image(rect.x + 14, rect.y + 10, 46, pictureOf(icon, tone), { groupIds }),
      textPart(x, rect.y + 9, kind, 14, TONES[tone][0], { groupIds }), textPart(x, rect.y + 28, title, 20, INK, { groupIds }),
    );
    if (facts.length) skeleton.push(textPart(x, rect.y + 59, facts.join("\n"), 14, MUTED, { groupIds }));
  });
  return { skeleton, ties, icons: [...icons].map(([src, fileId]) => ({ src, fileId })) };
}

// The Excalidraw drawing of a Terraform project: a box for each network and one for what stands outside, a card for each
// resource, and arrows along the traffic. No DOM; everything comes from the project.
import { BOX_PADDING, layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, textPart } from "../devops/diagramParts.js";
import { terraformTour } from "./terraformTour.js";
import { COLUMN_NAMES, PROVIDERS, PROVIDER_ICONS, ROLES } from "./terraformTypes.js";

const HEADER = 124;
const LINE = 17.5; // of a fact, 14 pixels tall
const WIDEST = 360;
const NETWORK_ICON = "/aws-icons/Arch_Networking-Content-Delivery/32/Arch_Amazon-Virtual-Private-Cloud_32.svg";
const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;

const tile = (color, shape) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect width="24" height="24" rx="5" fill="${color}" stroke="none"/>${shape}</svg>`)}`;
const CUBE = `<path d="m12 5 6 3.4v7.2L12 19l-6-3.4V8.400zM6.200 8.500 12 11.800l5.800-3.300M12 11.800V19"/>`;
const GLOBE = `<circle cx="12" cy="12" r="6.500"/><path d="M5.500 12h13M12 5.500c4 4 4 9 0 13M12 5.500c-4 4-4 9 0 13"/>`;
/** The picture for a resource; a plain cube in the colour of its role when there is none for its kind. */
export const terraformIcon = (node) => node.icon || tile(TONES[ROLES[node.role].tone][0], CUBE);

const kindOf = (card) => [card.label, card.many === "several" ? "several" : card.many > 1 ? `${card.many}×` : ""].filter(Boolean).join(" · ");

/** Arrows that do not run to the right start or end a bit off the middle where others already do, or two of them look like one that goes both ways. */
function apart(links, specs) {
  const step = ({ from, to }) => Math.sign(specs.get(to).column - specs.get(from).column);
  const leaves = (id, right) => links.some((link) => link.from === id && (right ? step(link) >= 0 : step(link) < 0));
  const arrives = (id, right) => links.some((link) => link.to === id && (right ? step(link) <= 0 : step(link) > 0));
  const at = (id, shift) => specs.get(id).height / 2 + shift;
  return links.map((link) => {
    const { from, to } = link;
    if (step(link) < 0 && (arrives(from, false) || leaves(to, true))) return { ...link, fromAt: at(from, 18), toAt: at(to, 18) };
    if (step(link) === 0 && leaves(to, true)) return { ...link, toAt: at(to, -14) };
    // A dashed arrow on top of a solid one cannot be seen.
    if (step(link) > 0 && link.kind === "access" && links.some((other) => other.from === from && other.kind === "traffic" && step(other) >= 0)) return { ...link, fromAt: at(from, 16) };
    return link;
  });
}

/** The whole drawing: `{ skeleton, ties, icons }`, as buildKubernetesScene gives them. */
export function buildTerraformScene(project, { newId = () => Math.random().toString(36).slice(2, 13), measure = measureText, grow = null } = {}) {
  const { cards, links, networks } = project;
  const run = newId();
  const byId = new Map(cards.map((card) => [card.id, card]));
  const linked = new Set(links.flatMap((link) => [link.from, link.to]));
  const spec = (card, siblings) => ({
    id: card.id, column: ROLES[card.role].column, loose: !linked.has(card.id) && siblings.some((other) => linked.has(other.id)),
    height: Math.round(66 + card.facts.length * LINE + (card.facts.length ? 6 : 0)),
    width: Math.min(WIDEST, Math.ceil(Math.max(measure(card.title, 20), measure(kindOf(card), 14), ...card.facts.map((fact) => measure(fact, 14)))) + 14 + 46 + 12 + 18),
  });
  const box = (id, mine, about) => ({ id, header: HEADER, cards: mine.map((card) => spec(card, mine)), ...about });
  const outside = cards.filter((card) => !networks.some((network) => network.id === card.network));
  const cloud = project.providers.map(({ id }) => PROVIDERS[id] || id).join(" and ") || "Cloud";
  const regions = [...new Set(project.providers.map((provider) => provider.region).filter(Boolean))].join(", ");
  const boxes = [
    ...(outside.length ? [box("\0outside", outside, { title: cloud, about: [regions, networks.length ? "Outside the networks" : "", plural(outside.length, "resource")], icon: PROVIDER_ICONS[project.providers[0]?.id] || tile(TONES.other[0], GLOBE) })] : []),
    ...networks.map((network) => {
      const mine = cards.filter((card) => card.network === network.id);
      return box(network.id, mine, { title: network.name, about: [network.label, ...network.facts, outside.length ? "" : regions], icon: /^(?:aws|module)/.test(network.id) ? NETWORK_ICON : tile(TONES.entry[0], GLOBE) });
    }).filter((item) => item.cards.length),
  ];
  const plan = layoutDiagram(boxes, apart(links, new Map(boxes.flatMap((item) => item.cards.map((entry) => [entry.id, entry])))), { left: 80, top: 80, grow });

  const icons = new Map();
  const picture = (src) => {
    if (!icons.has(src)) icons.set(src, `tf-icon-${run}-${icons.size}`);
    return icons.get(src);
  };
  const skeleton = [];
  const add = (element, data = {}) => skeleton.push({ roughness: 0, ...element, customData: { terraformDiagram: true, ...data } });
  const image = (x, y, size, src, extra = {}) => ({ type: "image", x, y, width: size, height: size, fileId: picture(src), status: "saved", scale: [1, 1], ...extra });
  const elementIds = new Map(cards.map((card, index) => [card.id, `tf-${run}-card-${index}`]));

  const reading = [...plan.cards].sort(([, a], [, b]) => Number(Boolean(a.loose)) - Number(Boolean(b.loose)) || a.column - b.column || a.y - b.y).map(([id]) => id);
  const tour = terraformTour(project, reading).map((step) => ({ ...step, show: step.show.map((id) => elementIds.get(id)), links: step.links.map((pair) => pair.map((id) => elementIds.get(id))) }));

  boxes.forEach((item, index) => {
    const rect = plan.boxes.get(item.id);
    add(boxPart(rect, item.id === "\0outside" ? "#64748b" : TONES.entry[0]), index === 0 && tour.length ? { tour } : {});
    add(image(rect.x + BOX_PADDING, rect.y + 24, 40, item.icon));
    add(textPart(rect.x + 90, rect.y + 16, fitText(item.title, 26, rect.width - 126, measure), 26, INK));
    add(textPart(rect.x + 90, rect.y + 48, fitText(item.about.filter(Boolean).join(" · "), 14, rect.width - 110, measure), 14, MUTED));
    const used = new Map(item.cards.filter((card) => !card.loose).map((card) => [plan.cards.get(card.id).column, card.column]));
    used.forEach((column, at) => add(textPart(plan.columns[at] + 2, rect.y + HEADER - 30, COLUMN_NAMES[column], 15, MUTED)));
    const loose = plan.loose.get(item.id);
    if (loose !== undefined && used.size) add(textPart(rect.x + BOX_PADDING + 2, loose - 30, "Not connected", 15, MUTED));
  });

  const ties = [];
  links.forEach((link, index) => {
    if (!plan.paths[index]) return;
    const id = `tf-${run}-arrow-${index}`;
    const access = link.kind === "access";
    add(arrowPart(id, plan.paths[index], TONES[ROLES[byId.get(access ? link.to : link.from).role].tone][0], { dashed: access }));
    ties.push({ id, from: elementIds.get(link.from), to: elementIds.get(link.to) });
  });

  cards.forEach((card) => {
    const rect = plan.cards.get(card.id);
    const { tone } = ROLES[card.role];
    const id = elementIds.get(card.id);
    const groupIds = [`${id}-group`];
    const textX = rect.x + 14 + 46 + 12;
    const room = rect.x + rect.width - 12 - textX;
    add(cardPart(rect, tone, { id, groupIds }), { terraformAddress: card.id });
    add(image(rect.x + 14, rect.y + 10, 46, terraformIcon(card), { groupIds }));
    add(textPart(textX, rect.y + 9, fitText(kindOf(card), 14, room, measure), 14, TONES[tone][0], { groupIds }));
    add(textPart(textX, rect.y + 28, fitText(card.title, 20, room, measure), 20, INK, { groupIds }));
    if (card.facts.length) add(textPart(textX, rect.y + 59, card.facts.map((fact) => fitText(fact, 14, room, measure)).join("\n"), 14, MUTED, { groupIds }));
  });
  return { skeleton, ties, cardIds: elementIds, icons: [...icons].map(([src, fileId]) => ({ src, fileId })) };
}

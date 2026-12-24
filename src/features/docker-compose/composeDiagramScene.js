// The drawing made from a Compose file: a card for each service, in columns from the way in to the databases, with its
// networks as coloured dots, its volumes hanging under it, and arrows that stay attached.
import { layoutDiagram } from "../devops/diagramLayout.js";
import { INK, MUTED, TONES, arrowPart, boxPart, cardPart, fitText, measureText, shortImage, textPart } from "../devops/diagramParts.js";
import { productIcon } from "../devops/productIcons.js";
import { planComposeDiagram } from "./composeDiagramLayout.js";
import { composeServiceType } from "./composeServiceType.js";
import { composeTour } from "./composeTour.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const TYPES = {
  web: ["#0284c7", '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>'],
  database: ["#15803d", '<ellipse cx="12" cy="6.5" rx="7" ry="2.7"/><path d="M5 6.5v11c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-11M5 12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7"/>'],
  worker: ["#b45309", '<circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.2 2.2M15.5 15.5l2.2 2.2M17.7 6.3l-2.2 2.2M8.5 15.5l-2.2 2.2"/>'],
  storage: ["#0f766e", '<rect x="4" y="5" width="16" height="6" rx="1.5"/><rect x="4" y="13" width="16" height="6" rx="1.5"/><path d="M8 8h.01M8 16h.01"/>'],
  server: ["#4f46e5", '<rect x="4" y="4.5" width="16" height="6.5" rx="1.5"/><rect x="4" y="13" width="16" height="6.5" rx="1.5"/><path d="M8 7.7h.01M8 16.2h.01M12 7.7h4M12 16.2h4"/>'],
  container: ["#475569", '<path d="m12 3.5 7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="m4.7 7.8 7.3 4.2 7.3-4.2M12 12v8.3"/>'],
};
const TYPE_TONES = { web: "entry", database: "storage", worker: "config", storage: "storage", server: "workload", container: "other" };
const NETWORK_COLORS = ["#0284c7", "#c026d3", "#ea580c", "#16a34a", "#4f46e5", "#be123c", "#0d9488", "#a16207"];
const iconUrl = ([color, art]) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" rx="7" fill="${color}"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`)}`;
const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The picture for a service: the product's logo when it is a known one, else what kind of service it is. */
export const composeIcon = (name, service) => productIcon(service?.image)?.url || iconUrl(TYPES[composeServiceType(name, service)]);

/** The one or two things worth knowing about a service. Environment variables are counted, never shown. */
export function composeFacts(service) {
  const context = typeof service?.build === "string" ? service.build : service?.build?.context;
  const image = service?.image ? shortImage(service.image) : context ? `Built from ${context}` : "No image yet";
  const ports = (Array.isArray(service?.ports) ? service.ports : [])
    .map((port) => (isRecord(port) ? [port.published, port.target].filter(Boolean).join(" → ") : String(port ?? "").replace(/:(?=[^:]*$)/, " → "))).filter(Boolean);
  const environment = service?.environment;
  const variables = Array.isArray(environment) ? environment.length : isRecord(environment) ? Object.keys(environment).length : 0;
  return [image, ports.length ? `Port${ports.length === 1 ? "" : "s"} ${ports.slice(0, 2).join(", ")}` : variables ? plural(variables, "variable") : ""].filter(Boolean);
}

/** `{ skeleton, files, ties }` for convertToExcalidrawElements(…, { regenerateIds: false }), addFiles and attachArrows. */
export function buildComposeScene(composeDocument, { newId = () => Math.random().toString(36).slice(2, 13), now = Date.now(), measure = measureText, grow = null } = {}) {
  const services = Object.entries(composeDocument?.services || {}).map(([name, service]) => [name, isRecord(service) ? service : {}]);
  const { positions, edges, resources } = planComposeDiagram(composeDocument);
  const columnXs = [...new Set([...positions.values()].map((position) => position.x))].sort((a, b) => a - b);
  const volumes = resources.filter((resource) => resource.kind === "VOLUME");
  // The network that Compose makes by itself joins everything, so it says nothing.
  const networks = resources.filter((resource) => resource.kind === "NETWORK" && resource.name !== "default");
  const networksOf = (name) => networks.map((network, index) => ({ name: network.name, color: NETWORK_COLORS[index % NETWORK_COLORS.length], members: network.members })).filter((network) => network.members.includes(name));

  // One height for all, so that cards next to each other line up.
  const lines = Math.max(1, ...services.map(([, service]) => composeFacts(service).length));
  const height = 58 + lines * 19 + (networks.length ? 26 : 0);
  // As wide as the words need, within reason.
  const widthFor = (...lines) => Math.min(420, 86 + Math.ceil(Math.max(...lines.map(([text, size]) => measure(text, size)))));
  const cards = services.map(([name, service]) => ({ id: `service:${name}`, column: columnXs.indexOf(positions.get(name).x), height, width: widthFor([name, 20], ...composeFacts(service).map((fact) => [fact, 14])) }));
  volumes.forEach((volume) => cards.push({ id: `volume:${volume.name}`, column: columnXs.length, height: 52, width: widthFor([volume.name, 16]), ...(volume.members.length === 1 ? { under: `service:${volume.members[0]}` } : {}) }));
  const links = [
    ...edges.map(({ from, to }) => ({ from: `service:${from}`, to: `service:${to}`, color: TONES.workload[0] })),
    ...volumes.flatMap((volume) => volume.members.map((member) => ({ from: `service:${member}`, to: `volume:${volume.name}`, color: TONES.storage[0], dashed: true }))),
  ];
  const plan = layoutDiagram([{ id: "project", header: 92, cards }], links, { left: 80, top: 80, grow });

  const run = newId();
  // Every id is new: a second diagram on the same canvas must not take over the parts of the first.
  const elementIds = new Map(cards.map((card, index) => [card.id, `compose-${run}-card-${index}`]));
  const skeleton = [];
  const files = new Map();
  const add = (element, data = {}) => skeleton.push({ roughness: 0, ...element, customData: { composeDiagram: true, ...data } });
  const picture = (key, dataURL) => {
    const id = `compose-icon-${key}`;
    files.set(id, { id, dataURL, mimeType: "image/svg+xml", created: now });
    return id;
  };

  const box = plan.boxes.get("project");
  const levels = columnXs.map((x) => services.map(([name]) => name).filter((name) => positions.get(name).x === x).sort((a, b) => plan.cards.get(`service:${a}`).y - plan.cards.get(`service:${b}`).y));
  const tour = composeTour(composeDocument, { levels, edges, volumes })
    .map((step) => ({ ...step, show: step.show.map((id) => elementIds.get(id)), links: step.links.map((pair) => pair.map((id) => elementIds.get(id))) }));
  add(boxPart(box, "#64748b"), tour.length ? { tour } : {});
  add({ type: "image", x: box.x + 36, y: box.y + 24, width: 40, height: 40, fileId: picture("project", productIcon("docker").url), status: "saved", scale: [1, 1] });
  add(textPart(box.x + 90, box.y + 16, fitText(composeDocument?.name || "Docker Compose", 26, box.width - 150, measure), 26, INK));
  add(textPart(box.x + 90, box.y + 48, [plural(services.length, "service"), networks.length && plural(networks.length, "network"), volumes.length && plural(volumes.length, "volume")].filter(Boolean).join(" · "), 14, MUTED));

  const ties = [];
  links.forEach((link, index) => {
    if (!plan.paths[index]) return;
    const id = `compose-${run}-arrow-${index}`;
    add(arrowPart(id, plan.paths[index], link.color, { dashed: link.dashed }));
    ties.push({ id, from: elementIds.get(link.from), to: elementIds.get(link.to) });
  });

  services.forEach(([name, service]) => {
    const rect = plan.cards.get(`service:${name}`);
    const id = elementIds.get(`service:${name}`);
    const groupIds = [`${id}-group`];
    const type = composeServiceType(name, service);
    const product = productIcon(service.image);
    const textX = rect.x + 72;
    const room = rect.x + rect.width - 12 - textX;
    add(cardPart(rect, TYPE_TONES[type], { id, groupIds }));
    add({ type: "image", x: rect.x + 14, y: rect.y + 14, width: 46, height: 46, fileId: picture(product?.id || type, product?.url || iconUrl(TYPES[type])), status: "saved", scale: [1, 1], groupIds });
    add(textPart(textX, rect.y + 12, fitText(name, 20, room, measure), 20, INK, { groupIds }));
    composeFacts(service).forEach((fact, index) => add(textPart(textX, rect.y + 43 + index * 19, fitText(fact, 14, room, measure), 14, MUTED, { groupIds })));
    let x = textX;
    networksOf(name).forEach((network) => {
      const label = fitText(network.name, 13, 90, measure);
      const width = 16 + measure(label, 13);
      if (x + width > rect.x + rect.width - 8) return;
      add({ type: "ellipse", x, y: rect.y + rect.height - 25, width: 9, height: 9, strokeColor: network.color, backgroundColor: network.color, fillStyle: "solid", strokeWidth: 1, groupIds });
      add(textPart(x + 14, rect.y + rect.height - 29, label, 13, network.color, { groupIds }));
      x += width + 12;
    });
  });

  volumes.forEach((volume) => {
    const rect = plan.cards.get(`volume:${volume.name}`);
    const id = elementIds.get(`volume:${volume.name}`);
    const groupIds = [`${id}-group`];
    add(cardPart(rect, "storage", { id, groupIds }));
    add({ type: "image", x: rect.x + 11, y: rect.y + 10, width: 32, height: 32, fileId: picture("storage", iconUrl(TYPES.storage)), status: "saved", scale: [1, 1], groupIds });
    add(textPart(rect.x + 54, rect.y + 5, "Volume", 13, TONES.storage[0], { groupIds }));
    add(textPart(rect.x + 54, rect.y + 22, fitText(volume.name, 16, rect.width - 66, measure), 16, INK, { groupIds }));
  });
  return { skeleton, files: [...files.values()], ties, cardIds: elementIds };
}

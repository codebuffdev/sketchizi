// The drawing made from a Compose file: cards for services, networks and volumes, with arrows that stay attached.
// Colours are the light ones; the canvas itself turns them dark in dark mode.
import { composeCardDetails, planComposeDiagram } from "./composeDiagramLayout.js";
import { composeServiceType } from "./composeServiceType.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const FONT = 2;
const INK = "#182b45";
const MUTED = "#4b5f79";
const TYPES = {
  web: ["#0284c7", '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>'],
  database: ["#15803d", '<ellipse cx="12" cy="6.5" rx="7" ry="2.7"/><path d="M5 6.5v11c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-11M5 12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7"/>'],
  worker: ["#b45309", '<circle cx="12" cy="12" r="3"/><path d="M12 4v3M12 17v3M4 12h3M17 12h3M6.3 6.3l2.2 2.2M15.5 15.5l2.2 2.2M17.7 6.3l-2.2 2.2M8.5 15.5l-2.2 2.2"/>'],
  storage: ["#0f766e", '<rect x="4" y="5" width="16" height="6" rx="1.5"/><rect x="4" y="13" width="16" height="6" rx="1.5"/><path d="M8 8h.01M8 16h.01"/>'],
  server: ["#4f46e5", '<rect x="4" y="4.5" width="16" height="6.5" rx="1.5"/><rect x="4" y="13" width="16" height="6.5" rx="1.5"/><path d="M8 7.7h.01M8 16.2h.01M12 7.7h4M12 16.2h4"/>'],
  container: ["#475569", '<path d="m12 3.5 7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="m4.7 7.8 7.3 4.2 7.3-4.2M12 12v8.3"/>'],
};
const iconUrl = ([color, art]) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="-4 -4 32 32"><rect x="-4" y="-4" width="32" height="32" rx="7" fill="${color}"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`)}`;

/** `{ skeleton, files }` for convertToExcalidrawElements(…, { regenerateIds: false }) and addFiles. */
export function buildComposeScene(composeDocument, { newId = () => Math.random().toString(36).slice(2, 13), now = Date.now() } = {}) {
  const services = Object.entries(composeDocument?.services || {}).map(([name, service]) => [name, isRecord(service) ? service : {}]);
  const layout = planComposeDiagram(composeDocument);
  const { positions, edges, resources, resourcePositions, cardWidth, cardHeight, left, top, resourceWidth, resourceHeight } = layout;
  const run = newId();
  // Every id is new: a second diagram on the same canvas must not take over the parts of the first.
  const serviceIds = new Map(services.map(([name], index) => [name, `compose-${run}-service-${index}`]));
  const skeleton = [];
  const files = new Map();
  const add = (element) => skeleton.push({ roughness: 0, ...element, customData: { composeDiagram: true } });
  const text = (x, y, value, fontSize, strokeColor, width, groupIds) => add({
    type: "text", x, y, text: value, fontSize, fontFamily: FONT, strokeColor, width, textAlign: "left", ...(groupIds ? { groupIds } : {}),
  });

  add({
    type: "rectangle", x: left - 40, y: top - 90, width: layout.width, height: layout.height, strokeColor: "#94a3b8",
    backgroundColor: "transparent", fillStyle: "solid", strokeStyle: "dashed", strokeWidth: 1, roundness: { type: 3 },
  });
  text(left - 16, top - 66, composeDocument?.name || "Docker Compose", 20, INK);

  // Lines first, so the cards are on top of them.
  resources.forEach((resource) => {
    const pos = resourcePositions.get(`${resource.kind}:${resource.name}`);
    if (!pos) return;
    resource.members.forEach((member) => {
      const from = positions.get(member);
      if (!from) return;
      const x = from.x + cardWidth / 2;
      const y = from.y + cardHeight;
      const dx = pos.x + resourceWidth / 2 - x;
      const dy = pos.y - y;
      const middle = Math.max(14, dy / 2);
      const volume = resource.kind === "VOLUME";
      add({
        type: "line", x, y, width: dx, height: dy, points: [[0, 0], [0, middle], [dx, middle], [dx, dy]],
        strokeColor: volume ? "#0d9488" : "#0284c7", strokeWidth: 1, strokeStyle: volume ? "solid" : "dashed",
      });
    });
  });

  services.forEach(([name, service]) => {
    const { x, y } = positions.get(name);
    const id = serviceIds.get(name);
    const groupIds = [`${id}-group`];
    const type = composeServiceType(name, service);
    const fileId = `compose-icon-${type}`;
    files.set(fileId, { id: fileId, dataURL: iconUrl(TYPES[type]), mimeType: "image/svg+xml", created: now });
    add({
      id, type: "rectangle", x, y, width: cardWidth, height: cardHeight, strokeColor: "#4779bf", backgroundColor: "#eaf2ff",
      fillStyle: "solid", strokeWidth: 1.5, roundness: { type: 3 }, groupIds,
    });
    add({ type: "image", x: x + 14, y: y + 14, width: 36, height: 36, fileId, status: "saved", scale: [1, 1], groupIds });
    text(x + 62, y + 21, name.length > 20 ? `${name.slice(0, 19)}…` : name, 18, INK, cardWidth - 76, groupIds);
    composeCardDetails(service).forEach((detail, index) => text(x + 16, y + 58 + index * 18, detail, 12, MUTED, cardWidth - 32, groupIds));
  });

  resources.forEach((resource, index) => {
    const pos = resourcePositions.get(`${resource.kind}:${resource.name}`);
    if (!pos) return;
    const volume = resource.kind === "VOLUME";
    const groupIds = [`compose-${run}-resource-${index}`];
    add({
      type: "rectangle", ...pos, width: resourceWidth, height: resourceHeight, strokeColor: volume ? "#0d9488" : "#0284c7",
      backgroundColor: volume ? "#e6f7f4" : "#e6f4fb", fillStyle: "solid", strokeWidth: 1, roundness: { type: 3 }, groupIds,
    });
    text(pos.x + 12, pos.y + 10, `${volume ? "Volume" : "Network"} · ${resource.name}`, 13, INK, resourceWidth - 24, groupIds);
    text(pos.x + 12, pos.y + 33, resource.members.join(" · "), 12, MUTED, resourceWidth - 24, groupIds);
  });

  edges.forEach(({ from, to }) => {
    const start = positions.get(from);
    const end = positions.get(to);
    if (!start || !end) return;
    const rightward = end.x > start.x;
    const x = rightward ? start.x + cardWidth : start.x;
    const y = start.y + cardHeight / 2;
    const dx = (rightward ? end.x : end.x + cardWidth) - x;
    const dy = end.y - start.y;
    add({
      type: "arrow", x, y, width: dx, height: dy, points: [[0, 0], [dx, dy]], strokeColor: "#4779bf", strokeWidth: 2, endArrowhead: "arrow",
      start: { id: serviceIds.get(from) }, end: { id: serviceIds.get(to) },
    });
  });
  return { skeleton, files: [...files.values()] };
}

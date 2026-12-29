import { routeOrthogonal, roundedPath } from "./orthogonalRouter.js";
import { formatRps, nodeCapacity } from "./trafficSimulator.js";
import { nodeFacets, serviceNames } from "./yamlPreview.js";
import { getPrimitive, isAnnotationKind } from "./primitives.js";
import { cardCopies, cardFacts, cardLine, edgeLabelPlace, edgeText } from "./cardText.js";
import { NODE_SIZE } from "./sceneModel.js";
import { iconShapesToSvg } from "./primitiveIconShapes.js";

const escapeXml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;",
}[char]));
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const STATUS = {
  healthy: "#22c55e", elevated: "#f59e0b", degraded: "#f59e0b",
  overloaded: "#f97316", lagging: "#f97316", down: "#ef4444",
};
const ACCENTS = {
  blue: "#60a5fa", violet: "#a78bfa", green: "#34d399", orange: "#fb923c",
  cyan: "#22d3ee", pink: "#f472b6", slate: "#94a3b8", amber: "#fbbf24",
  // Node accents used by the palette categories (emerald was previously missing and fell back to blue).
  emerald: "#34d399", sky: "#38bdf8", teal: "#2dd4bf", rose: "#fb7185",
};

/** Greedy word wrap for SVG <text> (which does not wrap). Long words are hard-broken; output is capped at `maxLines`. */
function wrapText(text, maxChars, maxLines) {
  const lines = [];
  for (const paragraph of String(text || "").split(/\r?\n/)) {
    let line = "";
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > maxChars) { if (line) { lines.push(line); line = ""; } lines.push(word.slice(0, maxChars)); word = word.slice(maxChars); }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
      else { lines.push(line); line = word; }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) { const kept = lines.slice(0, maxLines); kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(0, maxChars - 1))}…`; return kept; }
  return lines;
}

export function buildSystemDesignSvg({
  nodes = [], edges = [], simulation = null, mode = "canvas",
  background = "dark", darkMode = background === "dark", padding = 24,
} = {}) {
  const safeNodes = (nodes || []).filter((node) => node && Number.isFinite(Number(node.x)) && Number.isFinite(Number(node.y)));
  if (!safeNodes.length) return "";
  const byId = new Map(safeNodes.map((node) => [node.id, node]));
  const routes = (edges || []).filter((edge) => byId.has(edge.from) && byId.has(edge.to)).map((edge) => {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    const points = routeOrthogonal(from, edge.fromPort || "right", to, edge.toPort || "left");
    return { edge, points, path: roundedPath(points) };
  });
  const routePoints = routes.flatMap(({ points }) => points);
  const minX = Math.min(...safeNodes.map((node) => node.x), ...routePoints.map((point) => point.x));
  const minY = Math.min(...safeNodes.map((node) => node.y), ...routePoints.map((point) => point.y));
  const maxX = Math.max(...safeNodes.map((node) => node.x + Math.max(1, number(node.width, NODE_SIZE.width))), ...routePoints.map((point) => point.x));
  const maxY = Math.max(...safeNodes.map((node) => node.y + Math.max(1, number(node.height, NODE_SIZE.height))), ...routePoints.map((point) => point.y));
  const bounds = { x: minX - padding, y: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2 };
  const surface = background === "transparent" ? "none" : background === "dark" ? "#12141c" : "#ffffff";
  const card = darkMode ? "#1d2127" : "#ffffff";
  const border = darkMode ? "#3a424d" : "#dfe3e8";
  const primary = darkMode ? "#e8ebef" : "#1f2933";
  const secondary = darkMode ? "#a7b0bc" : "#59636f";
  const infraNodes = safeNodes.filter((node) => !isAnnotationKind(node.kind));
  const names = serviceNames(infraNodes);

  // Sections are drawn first (behind connectors and nodes): dashed, tinted grouping frame with a title tab.
  const sectionMarkup = safeNodes.filter((node) => node.kind === "section").map((node) => {
    const w = Math.max(1, number(node.width, 560)), h = Math.max(1, number(node.height, 340));
    const accent = ACCENTS[node.accent] || ACCENTS.slate;
    const title = escapeXml(String(node.label || "Section").toUpperCase());
    const tabWidth = Math.min(w - 28, Math.max(64, String(node.label || "Section").length * 7.6 + 24));
    return `<g data-node-id="${escapeXml(node.id)}" data-kind="section"><rect x="${node.x}" y="${node.y}" width="${w}" height="${h}" rx="18" fill="${accent}" fill-opacity=".08" stroke="${accent}" stroke-width="1.5" stroke-dasharray="8 6"/><rect x="${node.x + 14}" y="${node.y - 12}" width="${tabWidth}" height="24" rx="12" fill="${card}" stroke="${accent}" stroke-width="1.2"/><text x="${node.x + 14 + tabWidth / 2}" y="${node.y + 4}" text-anchor="middle" font-size="11" font-weight="700" letter-spacing=".5" fill="${primary}">${title}</text></g>`;
  }).join("");

  // Notes are sticky cards drawn above connectors, with the body text wrapped by hand.
  const noteMarkup = safeNodes.filter((node) => node.kind === "note").map((node) => {
    const w = Math.max(1, number(node.width, 220)), h = Math.max(1, number(node.height, 132));
    const accent = ACCENTS[node.accent] || ACCENTS.amber;
    const title = escapeXml(node.label || "Note");
    const lines = wrapText(node.text || "", Math.max(8, Math.floor((w - 28) / 6.4)), Math.max(1, Math.floor((h - 52) / 17)));
    const body = lines.map((line, index) => `<tspan x="${node.x + 14}" dy="${index === 0 ? 0 : 17}">${escapeXml(line)}</tspan>`).join("");
    return `<g data-node-id="${escapeXml(node.id)}" data-kind="note"><rect x="${node.x}" y="${node.y}" width="${w}" height="${h}" rx="10" fill="${card}" stroke="${accent}" stroke-opacity=".7" stroke-width="1.2"/><rect x="${node.x}" y="${node.y}" width="${w}" height="${h}" rx="10" fill="${accent}" fill-opacity=".16"/><path d="M ${node.x + 10} ${node.y + 2} H ${node.x + w - 10}" stroke="${accent}" stroke-width="4" stroke-linecap="round"/><text x="${node.x + 14}" y="${node.y + 26}" font-size="12.5" font-weight="700" fill="${primary}">${title}</text>${lines.some(Boolean) ? `<text x="${node.x + 14}" y="${node.y + 48}" font-size="12" fill="${primary}">${body}</text>` : ""}</g>`;
  }).join("");
  const edgeMarkup = routes.map(({ edge, points, path }) => {
    const line = darkMode ? "#7f8b9b" : "#7b8694";
    const words = edgeText(edge, simulation);
    const place = edgeLabelPlace(points, words, routes.map((route) => route.points));
    const name = place ? `<text x="${place.side === "right" ? place.x + 10 : place.x}" y="${place.side === "right" ? place.y + 4 : place.y - 8}" text-anchor="${place.side === "right" ? "start" : "middle"}" font-size="12" fill="${secondary}">${escapeXml(words)}</text>` : "";
    return `<g data-edge-id="${escapeXml(edge.id)}"><path d="${path}" fill="none" stroke="${line}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#sd-arrow)"${edge.lineStyle === "dashed" ? ' stroke-dasharray="7 5"' : ""}/>${name}</g>`;
  }).join("");
  // The same card as on the canvas: icon tile, name, what it does with traffic and its copies, a line of facts, and how full it is while traffic is running.
  const nodeMarkup = infraNodes.map((node) => {
    const w = Math.max(1, number(node.width, NODE_SIZE.width)), h = Math.max(1, number(node.height, NODE_SIZE.height));
    const accent = ACCENTS[node.accent] || ACCENTS.blue;
    const telemetry = simulation?.nodes?.[node.id] || null;
    const running = number(telemetry?.incomingRps) > 0;
    const status = telemetry?.status || (node.health === "down" ? "down" : node.health === "degraded" ? "elevated" : "healthy");
    const statusColor = STATUS[status] || STATUS.healthy;
    const line = cardLine({ node, mode, facets: nodeFacets(node, mode, names), telemetry, simulate: running });
    const lineColor = line.tone === "hot" ? STATUS.down : line.tone === "warm" ? STATUS.elevated : primary;
    const used = Number.isFinite(telemetry?.utilization) ? Math.max(0, Math.min(1, telemetry.utilization)) : 1;
    const x = node.x, y = node.y, middle = y + h / 2, textX = x + 64;
    const chars = Math.max(6, Math.floor((w - 74) / 7.9));
    const copies = cardCopies(node), about = cardFacts(node, running ? telemetry : null), markWidth = copies.length * 7 + 10;
    const names2 = wrapText(node.label || node.kind || "Component", chars, about ? 1 : 2);
    const room = Math.max(8, Math.floor((w - 74 - (copies ? markWidth + 2 : 0)) / 5.8));
    const facts = wrapText(line.short && line.text.length > room ? line.short : line.text, room, 1)[0] || "";
    const firstLine = middle - (about ? 14 : 3) - (names2.length - 1) * 8;
    const lineY = firstLine + (names2.length - 1) * 17 + 19;
    const title = names2.map((text, index) => `<tspan x="${textX}" dy="${index ? 17 : 0}">${escapeXml(text)}</tspan>`).join("");
    const glyph = node.customIcon?.src
      ? `<image href="${escapeXml(node.customIcon.src)}" x="${x + 20}" y="${middle - 13}" width="26" height="26" preserveAspectRatio="xMidYMid meet"/>`
      : node.customIcon?.svgPath
        ? `<path d="${escapeXml(node.customIcon.svgPath)}" transform="translate(${x + 21} ${middle - 12})" fill="${accent}"/>`
        : iconShapesToSvg(getPrimitive(node.kind)?.icon, { x: x + 22, y: middle - 11, size: 22, color: accent });
    const bar = running && node.kind !== "client"
      ? `<rect x="${x + 13}" y="${y + h - 6}" width="${w - 26}" height="3" rx="1.5" fill="${border}"/><rect x="${x + 13}" y="${y + h - 6}" width="${(w - 26) * used}" height="3" rx="1.5" fill="${statusColor}"/>`
      : "";
    const percent = running && telemetry.utilization != null ? ` · ${Number.isFinite(telemetry.utilization) ? Math.round(telemetry.utilization * 100) : "∞"}% in use` : "";
    return `<g data-node-id="${escapeXml(node.id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${card}" stroke="${status === "overloaded" || status === "down" ? statusColor : border}" stroke-width="1.2"/><rect x="${x + 13}" y="${middle - 20}" width="40" height="40" rx="11" fill="${accent}" fill-opacity=".15"/>${glyph}<text x="${textX}" y="${firstLine}" font-size="15" font-weight="600" fill="${primary}">${title}</text><text x="${textX}" y="${lineY}" font-size="12.5" fill="${lineColor}">${escapeXml(facts)}</text>${about ? `<text x="${textX}" y="${lineY + 18}" font-size="11.5" fill="${secondary}">${escapeXml(about)}</text>` : ""}${copies ? `<rect x="${x + w - 9 - markWidth}" y="${lineY - 13}" width="${markWidth}" height="17" rx="6" fill="${secondary}" fill-opacity=".15"/><text x="${x + w - 9 - markWidth / 2}" y="${lineY - 0.5}" text-anchor="middle" font-size="12" font-weight="600" fill="${secondary}">${escapeXml(copies)}</text>` : ""}${bar}<title>${escapeXml(node.label || node.kind || "Component")} · fits ${escapeXml(formatRps(nodeCapacity(node)))}/s${percent}</title></g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}" font-family="Inter, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif" role="img" aria-label="System Design architecture diagram"><defs><marker id="sd-arrow" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto"><path d="M0 0 L0 6 L8 3 z" fill="${darkMode ? "#7f8b9b" : "#7b8694"}"/></marker></defs>${surface !== "none" ? `<rect x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}" fill="${surface}"/>` : ""}${sectionMarkup}${edgeMarkup}${nodeMarkup}${noteMarkup}</svg>`;
}

export function svgToCanvas(svgString, scale = 1) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(image.naturalWidth * scale);
      canvas.height = Math.ceil(image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) { URL.revokeObjectURL(url); reject(new Error("Canvas is unavailable")); return; }
      context.scale(scale, scale);
      context.drawImage(image, 0, 0);
      URL.revokeObjectURL(url);
      resolve(canvas);
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Unable to render System Design SVG")); };
    image.src = url;
  });
}

export async function exportSystemDesignImage(options = {}) {
  const svg = buildSystemDesignSvg(options);
  if (!svg) throw new Error("No System Design nodes to export");
  if (options.format === "svg") return new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const canvas = await svgToCanvas(svg, options.scale || 1);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Unable to encode PNG")), "image/png"));
}

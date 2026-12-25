// The network as a file: a picture, or the configurations as text.
import { configText, shortAddress } from "./networkConfigText.js";
import { H, W, cableLines } from "./networkGeometry.js";
import { isCiscoLike, kindOf } from "./networkModel.js";
import { findProblems } from "./networkSim.js";

const escape = (text) => String(text).replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const LIGHT = { page: "#f8fafc", card: "#ffffff", border: "#cbd5e1", text: "#0f172a", soft: "#556274", icon: "#047857", good: "#059669", bad: "#dc2626", warn: "#b45309", setup: "#94a3b8" };
const DARK = { page: "#0f172a", card: "#1e293b", border: "#475569", text: "#e7edf5", soft: "#a3b1c4", icon: "#34d399", good: "#10b981", bad: "#f87171", warn: "#fbbf24", setup: "#64748b" };
const SANS = "Inter, 'Segoe UI', Roboto, Arial, sans-serif", MONO = "'JetBrains Mono', Consolas, Menlo, monospace";

/** `{ svg, width, height }`. `iconOf(kind)` gives the drawing of a machine, as SVG for a 24 by 24 box. */
export function pictureSvg(lab, { dark = false, iconOf = () => "" } = {}) {
  const look = dark ? DARK : LIGHT, margin = 40, xs = lab.devices.map((device) => device.x), ys = lab.devices.map((device) => device.y);
  const left = Math.min(...xs) - margin, top = Math.min(...ys) - margin, width = Math.ceil(Math.max(...xs) + W + margin - left), height = Math.ceil(Math.max(...ys) + H + margin - top);
  const levels = new Map(), rank = { setup: 1, warn: 2, bad: 3 };
  for (const { link, level } of findProblems(lab)) if (link && (rank[levels.get(link)] || 0) < rank[level]) levels.set(link, level);
  const lines = cableLines(lab), round = (value) => Math.round(value * 10) / 10;
  const cables = lab.links.map((link) => {
    const line = lines.get(link.id), level = levels.get(link.id) || "good", style = link.media === "fibre" ? 'stroke-width="3.4" stroke-dasharray="1 6"' : `stroke-width="2.4"${level === "setup" ? ' stroke-dasharray="7 6"' : ""}`;
    const name = (spot, port) => `<rect x="${round(spot.x - port.length * 3.1 - 5)}" y="${round(spot.y - 8)}" width="${round(port.length * 6.2 + 10)}" height="16" rx="5" fill="${look.page}"/><text x="${round(spot.x)}" y="${round(spot.y + 3.5)}" text-anchor="middle" font-family="${MONO}" font-size="10" fill="${look.soft}">${escape(port)}</text>`;
    return `<line x1="${round(line.from.x)}" y1="${round(line.from.y)}" x2="${round(line.to.x)}" y2="${round(line.to.y)}" stroke="${look[level]}" stroke-linecap="round" ${style}/>${line.short ? "" : name(line.a, link.a.port) + name(line.b, link.b.port)}`;
  });
  const cards = lab.devices.map((device) => {
    const address = shortAddress(device) || (kindOf(device).role === "switch" ? "" : "no address"), middle = device.x + W / 2;
    return `<rect x="${device.x}" y="${device.y}" width="${W}" height="${H}" rx="12" fill="${look.card}" stroke="${look.border}" stroke-width="1.5"/>`
      + `<g transform="translate(${middle - 13} ${device.y + 9}) scale(${round(26 / 24 * 10) / 10})" fill="none" stroke="${look.icon}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${iconOf(device.kind)}</g>`
      + `<text x="${middle}" y="${device.y + 53}" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${look.text}">${escape(cut(device.name, 17))}</text>`
      + `<text x="${middle}" y="${device.y + 68}" text-anchor="middle" font-family="${MONO}" font-size="10" fill="${look.soft}">${escape(cut(address, 19))}</text>`;
  });
  return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${look.page}"/>${cables.join("")}${cards.join("")}</svg>` };
}

/** The configuration of every machine, one after the other. */
export const allConfigs = (lab) => lab.devices.filter((device) => kindOf(device).role !== "internet").map((device) => {
  const { ports, gateway, dns } = device.config;
  return `! ===== ${device.name} (${kindOf(device).label}) =====\n${isCiscoLike(device) ? configText(device, { paste: true }) : [...Object.entries(ports).map(([name, port]) => { const from = port.mode === "dhcp" ? port.lease : port; return `${name}: ${from?.ip ? `${from.ip}/${from.prefix}` : "no address"}${port.mode === "dhcp" ? " (DHCP)" : ""}`; }), ...(gateway ? [`gateway: ${gateway}`] : []), ...(dns ? [`name server: ${dns}`] : [])].join("\n")}\n`;
}).join("\n");

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob), link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export const saveText = (text, name, type) => saveBlob(new Blob([text], { type }), name);
/** Saves the picture as PNG, twice as large as on the screen; a very large network a little less. */
export async function savePicture({ svg, width, height }, name) {
  const image = new Image(), scale = Math.min(2, 8000 / Math.max(width, height));
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(width * scale), height: Math.round(height * scale) });
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("no picture");
  saveBlob(blob, name);
}

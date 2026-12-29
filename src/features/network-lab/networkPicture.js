// The network as a file: a picture, or the configurations as text.
import { configText, shortAddress } from "./networkConfigText.js";
import { H, W, cableLabels, cableLines } from "./networkGeometry.js";
import { isCiscoLike, kindOf } from "./networkModel.js";
import { NOTE, allItems, boundsOf, boxOf, marksOf, noteLines } from "./networkMarks.js";
import { findProblems } from "./networkSim.js";

const escape = (text) => String(text).replace(/[&<>"]/g, (sign) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[sign]);
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);
const LIGHT = { page: "#f8fafc", note: "#fdf3d3", card: "#ffffff", border: "#dfe3e8", text: "#1f2933", soft: "#59636f", good: "#8a95a3", bad: "#dc2626", warn: "#b45309", setup: "#94a3b8", pc: "#0284c7", server: "#c26a05", switch: "#059669", router: "#e11d48", internet: "#7c5cd6" };
const DARK = { page: "#121212", note: "#3a3322", card: "#1d2127", border: "#343b45", text: "#e8ebef", soft: "#a7b0bc", good: "#6d7887", bad: "#f08983", warn: "#e0ab55", setup: "#64707e", pc: "#6fb3e0", server: "#e0ab55", switch: "#5fc39a", router: "#e08a9c", internet: "#a99bea" };
const SANS = "Inter, 'Segoe UI', Roboto, Arial, sans-serif";

/** `{ svg, width, height }`. `iconOf(kind)` gives the drawing of a machine, as SVG for a 24 by 24 box. */
export function pictureSvg(lab, { dark = false, addresses = true, iconOf = () => "" } = {}) {
  const look = dark ? DARK : LIGHT, margin = 40, pen = globalThis.document?.createElement("canvas").getContext("2d");
  if (pen) pen.font = `13px ${SANS}`;
  const measure = pen ? (text) => pen.measureText(text).width : undefined, around = boundsOf(allItems(lab), measure);
  const left = around.x - margin, top = around.y - margin, width = Math.ceil(around.width + margin * 2), height = Math.ceil(around.height + margin * 2);
  const levels = new Map(), rank = { setup: 1, warn: 2, bad: 3 };
  for (const { link, level } of findProblems(lab)) if (link && (rank[levels.get(link)] || 0) < rank[level]) levels.set(link, level);
  const lines = cableLines(lab), round = (value) => Math.round(value * 10) / 10;
  const cables = lab.links.map((link) => {
    const line = lines.get(link.id), level = levels.get(link.id) || "good", style = link.media === "fibre" ? 'stroke-width="3.4" stroke-dasharray="1 6"' : `stroke-width="2"${level === "setup" ? ' stroke-dasharray="7 6"' : ""}`;
    return `<line x1="${round(line.from.x)}" y1="${round(line.from.y)}" x2="${round(line.to.x)}" y2="${round(line.to.y)}" stroke="${look[level]}" stroke-linecap="round" ${style}/>`;
  });
  const labels = cableLabels(lab, lines, { ports: () => true, addresses }).map(({ x, y, width: wide, height: high, rows }) => `<rect x="${round(x - wide / 2)}" y="${round(y - high / 2)}" width="${round(wide)}" height="${round(high)}" rx="5" fill="${look.page}"/>`
    + rows.map((row, index) => `<text x="${round(x)}" y="${round(y - high / 2 + 13 + index * 14)}" text-anchor="middle" font-family="${SANS}" font-size="11" fill="${look.soft}">${escape(row)}</text>`).join(""));
  const cards = lab.devices.map((device) => {
    const address = shortAddress(device).replace(/\/24$/, ""), color = look[device.kind] || look.soft, { x, y } = device;
    return `<rect x="${x}" y="${y}" width="${W}" height="${H}" rx="13" fill="${look.card}" stroke="${look.border}"/>`
      + `<rect x="${x + 12}" y="${y + 14}" width="32" height="32" rx="9" fill="${color}" fill-opacity="0.15"/>`
      + `<g transform="translate(${x + 18} ${y + 20}) scale(0.83)" fill="none" stroke="${color}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${iconOf(device.kind)}</g>`
      + `<text x="${x + 53}" y="${y + 27}" font-family="${SANS}" font-size="13.5" font-weight="600" fill="${look.text}">${escape(cut(device.name, 12))}</text>`
      + `<text x="${x + 53}" y="${y + 43}" font-family="${SANS}" font-size="11.5" fill="${look.soft}">${escape(cut(address, 17))}</text>`;
  });
  const areas = marksOf(lab).filter((mark) => mark.kind === "area").map(({ x, y, width: wide, height: high, text }) => `<rect x="${x}" y="${y}" width="${wide}" height="${high}" rx="16" fill="none" stroke="${look.setup}" stroke-width="1.5"/><text x="${x + 14}" y="${y + 23}" font-family="${SANS}" font-size="13" font-weight="600" fill="${look.soft}">${escape(text)}</text>`);
  const notes = marksOf(lab).filter((mark) => mark.kind === "note").map((mark) => {
    const { x, y, width: wide, height: high } = boxOf(mark, measure);
    return `<rect x="${x}" y="${y}" width="${wide}" height="${high}" rx="8" fill="${look.note}"/>${noteLines(mark.text, measure).map((line, index) => `<text x="${x + NOTE.pad}" y="${y + 20 + index * NOTE.line}" font-family="${SANS}" font-size="13" fill="${look.text}">${escape(line)}</text>`).join("")}`;
  });
  return { width, height, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${look.page}"/>${areas.join("")}${cables.join("")}${labels.join("")}${cards.join("")}${notes.join("")}</svg>` };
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

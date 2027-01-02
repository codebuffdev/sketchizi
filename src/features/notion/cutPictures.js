// The pictures of a canvas that goes to Notion in small pieces: first a numbered map of the whole drawing, which also carries
// the drawing itself (pngDrawing.js), then one picture for every rectangle, in order, each under its own heading.

import { serializeDrawing } from "../../fileSystem.js";
import { withoutComments } from "../comments/commentModel.js";
import { renderAreaSvg, svgToPngBlob } from "../links/diagramPicture.js";
import { svgSize } from "../links/embedToCanvas.js";
import { cutNames, mapArea } from "./canvasCuts.js";
import { addDrawing, packDrawing } from "./pngDrawing.js";

const MAP_WIDTH = 2000;
const INK = "#4a7de0";

export const mapName = (count) => `Map of the ${count} images`;

/** The map's picture in a page opened from Notion: `{ count, blockId }`, or null when the page holds no divided canvas. */
export function findMapPicture(markdown) {
  const match = /!\[Map of the (\d{1,3}) images[^\]]*\]\([^)\s]*#sketchizi-block=([0-9a-f]{32})\)/i.exec(String(markdown || ""));
  return match ? { count: Number(match[1]), blockId: match[2] } : null;
}

/** The rectangles and their numbers, drawn over the map. */
export function cutMarks(cuts, area) {
  const unit = Math.max(area.w, area.h * 1.2) / 100;
  return cuts.map((cut, i) => {
    const [x, y] = [cut.x - area.x, cut.y - area.y];
    return `<rect x="${x}" y="${y}" width="${cut.w}" height="${cut.h}" fill="none" stroke="${INK}" stroke-width="${unit * 0.16}"/>`
      + `<circle cx="${x + unit * 1.6}" cy="${y + unit * 1.6}" r="${unit * 1.15}" fill="${INK}"/>`
      + `<text x="${x + unit * 1.6}" y="${y + unit * 2.1}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${unit * 1.35}" text-anchor="middle" fill="#ffffff">${i + 1}</text>`;
  }).join("");
}

async function mapPicture({ tab, elements }, cuts, limit) {
  const area = mapArea(cuts, elements);
  const svg = (await renderAreaSvg(tab, area)).replace(/<\/svg>\s*$/, `<g>${cutMarks(cuts, area)}</g></svg>`);
  const { width } = svgSize(svg);
  const packed = await packDrawing(serializeDrawing({
    elements: withoutComments(elements), appState: tab.snapshot?.appState, files: tab.snapshot?.files, format: "sketchizi",
    metadata: { name: tab.name || "" },
  })).catch(() => null);
  let scale = Math.min(2, MAP_WIDTH / Math.max(1, width));
  let blob = await svgToPngBlob(svg, scale);
  // The drawing matters more than a sharp map: the pictures below it are the sharp ones.
  for (let round = 0; round < 3 && blob && blob.size + (packed?.length || 0) + 12 > limit; round += 1) {
    scale *= 0.7;
    blob = await svgToPngBlob(svg, scale);
  }
  if (!blob) return null;
  if (!packed || blob.size + packed.length + 12 > limit) return { blob, scale, drawing: false };
  return { blob: new Blob([addDrawing(new Uint8Array(await blob.arrayBuffer()), packed)], { type: "image/png" }), scale, drawing: true };
}

/** `{ markdown, candidates }` for the save panel, like buildTabNotionContent gives for one picture. */
export function dividedContent(divide, cuts) {
  const names = cutNames(cuts, divide.elements);
  const place = ({ x, y, w, h }) => [x, y, w, h].map(Math.round).join("_").replace(/-/g, "m");
  const used = new Set();
  const keyed = (key) => { let unique = key; for (let n = 2; used.has(unique); n += 1) unique = `${key}-${n}`; used.add(unique); return unique; };
  const shared = { kind: "part", code: "", tabId: divide.tab.id, tab: divide.tab, embedded: true, defaultSelected: true };
  // The map's key changes with every rectangle, because they are drawn on it.
  let stamp = 7;
  for (const char of cuts.map(place).join("|")) stamp = (stamp * 31 + char.charCodeAt(0)) >>> 0;
  const map = { ...shared, key: `map-${stamp.toString(36)}`, name: mapName(cuts.length), note: "The whole canvas, with the numbers", isMap: true, picture: (limit) => mapPicture(divide, cuts, limit) };
  const parts = cuts.map((cut, i) => ({
    ...shared, key: keyed(`cut-${place(cut)}`), name: `${i + 1} of ${cuts.length}`, note: names[i], noLink: true, render: () => renderAreaSvg(divide.tab, cut),
  }));
  const candidates = [map, ...parts].map((one, order) => ({ ...one, order }));
  const fence = (key) => `\`\`\`sketchizi-canvas\n${key}\n\`\`\``;
  const markdown = [fence(map.key), ...parts.map((part, i) => `## ${i + 1}. ${names[i]}\n\n${fence(part.key)}`)].join("\n\n");
  return { markdown, candidates };
}

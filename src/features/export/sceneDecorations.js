// What Sketchizi paints over Excalidraw's canvas (grid fills, rich text, rectangle titles), for exported pictures.
// Excalidraw's exporter does not know about any of it. Both outputs use the painters that draw the screen:
//   paintDecorations()   -> a canvas (PNG)
//   decorationsMarkup()  -> SVG markup, in scene coordinates
// No Excalidraw import and no DOM, so it runs in node tests.

import { cornerRadius, getGridFill, gridLines, occludesGrid, paintGridFills } from "../canvas/gridFill.js";
import { TITLE_GAP, TITLE_HEIGHT, TITLE_INSET, TITLE_MAX_WIDTH, getTitle, isTitleableRectangle } from "../canvas/rectangleTitle.js";
import { getBadge } from "../canvas/richText/charModel.js";
import { needsRichPaint } from "../canvas/richText/layout.js";
import { paintRichText } from "../canvas/richText/paint.js";
import { luminance } from "../canvas/textEditorFrame.js";
import { colorAttrs, createSvgContext } from "./svgContext.js";

const TITLE_FONT = "600 13px Inter, system-ui, sans-serif";
const TITLE_PADDING = 7; // the on-screen label's padding + border

const hasGrid = (element) => !element.isDeleted && Boolean(getGridFill(element));
const hasTitle = (element) => isTitleableRectangle(element) && Boolean(getTitle(element));

export const hasDecorations = (elements) => elements.some((element) => hasGrid(element) || hasTitle(element) || needsRichPaint(element));

/** Axis-aligned box of a (possibly rotated) box-shaped element, grown by `padX` / `padY` in its own frame. */
function rotatedBox(element, padX = 0, padY = 0) {
  const angle = Number(element.angle) || 0;
  const w = element.width + padX * 2;
  const h = element.height + padY * 2;
  const halfW = (Math.abs(w * Math.cos(angle)) + Math.abs(h * Math.sin(angle))) / 2;
  const halfH = (Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle))) / 2;
  const cx = element.x + element.width / 2;
  const cy = element.y + element.height / 2;
  return { minX: cx - halfW, minY: cy - halfH, maxX: cx + halfW, maxY: cy + halfH };
}

function fitTitle(ctx, title) {
  const room = TITLE_MAX_WIDTH - TITLE_PADDING * 2;
  if (ctx.measureText(title).width <= room) return title;
  const chars = Array.from(title);
  while (chars.length && ctx.measureText(`${chars.join("")}…`).width > room) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

function paintTitles(ctx, elements, background) {
  const titled = elements.filter(hasTitle);
  if (!titled.length) return;
  ctx.save();
  ctx.font = TITLE_FONT;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const backdrop = background ? luminance(background) : null;
  ctx.fillStyle = backdrop !== null && backdrop < 0.2 ? "#f1f3f5" : "#1e1e1e";
  for (const element of titled) {
    const box = rotatedBox(element);
    // 4.5: from the middle of the label down to the baseline of 13px text.
    ctx.fillText(fitTitle(ctx, getTitle(element)), box.minX + TITLE_INSET + TITLE_PADDING, box.minY - TITLE_GAP - TITLE_HEIGHT / 2 + 4.5);
  }
  ctx.restore();
}

/** How far decorations reach beyond `bounds` (scene units); a badge, a panel or a title can lie outside its element. */
export function decorationOverflow(elements, bounds) {
  let overflow = 0;
  const include = (box) => {
    overflow = Math.max(overflow, bounds.minX - box.minX, bounds.minY - box.minY, box.maxX - bounds.maxX, box.maxY - bounds.maxY);
  };
  for (const element of elements) {
    if (needsRichPaint(element)) {
      const fontSize = Number(element.fontSize) || 20;
      const badge = getBadge(element);
      // Same reach as the badge and the callout / code panels in richText/paint.js.
      include(rotatedBox(element, badge ? Math.max(10, fontSize * 0.5) : 10, badge ? Math.max(5, fontSize * 0.3) : 2));
    }
    if (hasTitle(element)) {
      const box = rotatedBox(element);
      const left = box.minX + TITLE_INSET;
      include({ minX: left, minY: box.minY - TITLE_GAP - TITLE_HEIGHT, maxX: Math.max(box.maxX, left + TITLE_MAX_WIDTH), maxY: box.maxY });
    }
  }
  return Math.ceil(overflow);
}

/** Paints on `ctx`, already scaled scene -> pixels. Use a canvas of its own: grid fills are knocked out with erasing. */
export function paintDecorations(ctx, elements, { background = null } = {}) {
  paintGridFills(ctx, elements);
  paintRichText(ctx, elements, { background });
  paintTitles(ctx, elements, background);
}

/* ------------------------------------------------------------------ SVG */

const n = (value) => String(Math.round((Number(value) || 0) * 1000) / 1000);
const rotation = (element) => (element.angle
  ? ` transform="rotate(${n((element.angle * 180) / Math.PI)} ${n(element.x + element.width / 2)} ${n(element.y + element.height / 2)})"` : "");

/** Interior of a shape, the SVG twin of buildShapePath() in gridFill.js. */
function shapeMarkup(element, attributes = "") {
  const { x, y, width: w, height: h } = element;
  const rest = `${rotation(element)}${attributes}/>`;
  if (element.type === "ellipse") return `<ellipse cx="${n(x + w / 2)}" cy="${n(y + h / 2)}" rx="${n(Math.abs(w / 2))}" ry="${n(Math.abs(h / 2))}"${rest}`;
  if (element.type === "diamond") return `<path d="M${n(x + w / 2)} ${n(y)}L${n(x + w)} ${n(y + h / 2)}L${n(x + w / 2)} ${n(y + h)}L${n(x)} ${n(y + h / 2)}Z"${rest}`;
  const pad = element.type === "text" ? 2 : 0;
  const radius = element.type === "text" ? 0 : cornerRadius(element);
  return `<rect x="${n(x - pad)}" y="${n(y - pad)}" width="${n(w + pad * 2)}" height="${n(h + pad * 2)}"${radius ? ` rx="${n(radius)}"` : ""}${rest}`;
}

/** Ids come from the content: the same drawing always gives the same SVG, and two pictures on a page cannot clash. */
function idFor(prefix, content) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < content.length; i += 1) {
    a = Math.imul(a ^ content.charCodeAt(i), 0x01000193);
    b = (Math.imul(b, 33) + content.charCodeAt(i)) | 0;
  }
  return `${prefix}-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

function gridMarkup(element, above, mapColor) {
  const grid = getGridFill(element);
  const d = gridLines(element, { gap: grid.gap, roughness: element.roughness, seed: element.seed }).map((line) => {
    const end = `${n(line.x2)} ${n(line.y2)}`;
    return `M${n(line.x1)} ${n(line.y1)}${element.roughness > 0 && line.bow
      ? `Q${n((line.x1 + line.x2) / 2 + line.bow)} ${n((line.y1 + line.y2) / 2 + line.bow)} ${end}` : `L${end}`}`;
  }).join("");
  if (!d) return "";
  const clip = shapeMarkup(element);
  const clipId = idFor("sk-grid-clip", clip);
  const box = rotatedBox(element, 1, 1);
  const holes = above.filter((other) => {
    if (!occludesGrid(other)) return false;
    const hole = rotatedBox(other, 2, 2);
    return hole.minX < box.maxX && hole.maxX > box.minX && hole.minY < box.maxY && hole.maxY > box.minY;
  }).map((other) => shapeMarkup(other, ' fill="#000"')).join("");
  const area = `x="${n(box.minX)}" y="${n(box.minY)}" width="${n(box.maxX - box.minX)}" height="${n(box.maxY - box.minY)}"`;
  const maskId = holes && idFor("sk-grid-mask", area + holes);
  const opacity = (Number(element.opacity) || 100) / 100;
  return `<clipPath id="${clipId}">${clip}</clipPath>`
    + (holes ? `<mask id="${maskId}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="#fff"/>${holes}</mask>` : "")
    + `<g${holes ? ` mask="url(#${maskId})"` : ""}><g clip-path="url(#${clipId})">`
    + `<path d="${d}"${rotation(element)} fill="none"${colorAttrs("stroke", grid.color, mapColor)} stroke-width="${n(grid.weight)}" stroke-linecap="round"`
    + `${opacity < 1 ? ` opacity="${n(opacity)}"` : ""}/></g></g>`;
}

/** @param {{ measureText: (font: string, text: string) => TextMetrics, mapColor?: (color: string) => string, background?: string|null }} options */
export function decorationsMarkup(elements, { measureText, mapColor, background = null }) {
  const grids = elements.map((element, index) => (hasGrid(element) ? gridMarkup(element, elements.slice(index + 1), mapColor) : "")).join("");
  const ctx = createSvgContext({ measureText, mapColor });
  paintRichText(ctx, elements, { background });
  paintTitles(ctx, elements, background);
  return grids + ctx.toMarkup();
}

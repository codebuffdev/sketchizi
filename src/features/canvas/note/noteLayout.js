// The look of a note. The editor and the bitmap on the canvas use the same measures and the same paper.
import { wrapCell } from "../table/tableLayout.js";
import { NOTE_MARGIN, itemMarker } from "./noteModel.js";

const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
export const NOTE_FONTS = Object.freeze({ title: `700 24px ${SANS}`, meta: `400 13px ${SANS}`, body: "400 17px Kalam, cursive" });
export const NOTE_METRICS = Object.freeze({ padX: 20, head: 37, titleLine: 30, metaLine: 22, metaGap: 15, bodyLine: 29, bodyInset: 6, foot: 43, tagPad: 8, tagGap: 11, hang: 23 });

let context = null;
export function measureNote(text, font) {
  context ||= document.createElement("canvas").getContext("2d");
  context.font = font;
  return context.measureText(text).width;
}

/** Positions inside the element. `editing` keeps room for the title and the tag while they are still empty. */
export function layoutNote(data, { editing = false, measure = measureNote } = {}) {
  const m = NOTE_METRICS;
  const paper = { x: NOTE_MARGIN.x, y: NOTE_MARGIN.y, width: data.width - NOTE_MARGIN.x * 2 };
  const left = paper.x + m.padX, width = paper.width - m.padX * 2;
  let y = paper.y + m.head;
  const title = { y, lines: data.title.trim() || editing ? wrapCell(data.title, width, (text) => measure(text, NOTE_FONTS.title)) : [] };
  if (title.lines.length) y += title.lines.length * m.titleLine + 6;
  const meta = data.tag || data.date || editing ? { y, tagWidth: data.tag || editing ? Math.ceil(measure(data.tag || "#To-Do", NOTE_FONTS.meta)) + m.tagPad * 2 : 0 } : null;
  if (meta) y += m.metaLine + m.metaGap;
  const bodyWidth = width - m.bodyInset - m.hang; // a wrapped list item continues under its text, so its lines need this room
  const lines = data.text.split("\n").flatMap((paragraph, index) => {
    const marker = itemMarker(paragraph);
    const indent = marker ? measure(marker[0], NOTE_FONTS.body) : 0;
    return wrapCell(paragraph, bodyWidth, (text) => measure(text, NOTE_FONTS.body))
      .map((text, row) => ({ text, paragraph: index, marker: marker && row === 0 ? marker : null, done: marker?.[2] === "☑", x: row ? Math.min(m.hang, indent) : 0 }));
  });
  const height = Math.max(data.height, y + lines.length * m.bodyLine + m.foot + NOTE_MARGIN.y);
  paper.height = height - NOTE_MARGIN.y * 2;
  const rows = Math.floor((paper.y + paper.height - m.foot - y) / m.bodyLine + 0.01);
  return { width: data.width, height, paper, left, contentWidth: width, title, meta, body: { x: left + m.bodyInset, y, width: bodyWidth, lines, rows } };
}

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const mix = (hex, other, amount) => `rgb(${rgb(hex).map((value, i) => Math.round(value + (other[i] - value) * amount)).join(", ")})`;

/** Ink that can be read on the paper, also on a dark colour of one's own. */
export function noteInk(color) {
  const [r, g, b] = rgb(color);
  const ink = r * 0.299 + g * 0.587 + b * 0.114 > 120 ? "28, 30, 24" : "248, 248, 244";
  return { text: `rgb(${ink})`, muted: `rgba(${ink}, .6)`, line: `rgba(${ink}, .14)`, chip: `rgba(${ink}, .09)` };
}

function paperPath(ctx, { x, y, width, height }, curl) {
  const r = 9, right = x + width, bottom = y + height;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(right, y, right, y + r, r);
  ctx.lineTo(right, bottom - curl - 5);
  ctx.quadraticCurveTo(right, bottom - curl + 1, right - 4, bottom - curl + 5);
  ctx.quadraticCurveTo(right - curl * 0.42, bottom - curl * 0.5, right - curl + 5, bottom - 5);
  ctx.quadraticCurveTo(right - curl, bottom, right - curl - 7, bottom);
  ctx.arcTo(x, bottom, x, bottom - r, r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function drawCurl(ctx, { x, y, width, height }, curl, color, scale) {
  const right = x + width, bottom = y + height;
  const tip = [right - curl * 0.86, bottom - curl * 0.88];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(right - 1, bottom - curl + 1);
  ctx.bezierCurveTo(right - curl * 0.25, bottom - curl * 0.86, right - curl * 0.5, bottom - curl * 0.9, tip[0] + 5, tip[1]);
  ctx.quadraticCurveTo(tip[0], tip[1], tip[0], tip[1] + 5);
  ctx.bezierCurveTo(right - curl * 0.86, bottom - curl * 0.5, right - curl * 0.86, bottom - curl * 0.25, right - curl + 1, bottom - 1);
  ctx.quadraticCurveTo(right - curl * 0.42, bottom - curl * 0.5, right - 1, bottom - curl + 1);
  ctx.closePath();
  const fold = ctx.createLinearGradient(tip[0], tip[1], right - curl * 0.42, bottom - curl * 0.44);
  fold.addColorStop(0, mix(color, [70, 72, 40], 0.12));
  fold.addColorStop(0.45, mix(color, [70, 72, 40], 0.34));
  fold.addColorStop(0.8, mix(color, [255, 255, 255], 0.5));
  fold.addColorStop(1, mix(color, [70, 72, 40], 0.16));
  Object.assign(ctx, { shadowColor: "rgba(40, 42, 20, .3)", shadowBlur: 5 * scale, shadowOffsetX: -1.5 * scale, shadowOffsetY: -1 * scale, fillStyle: fold });
  ctx.fill();
  ctx.restore();
}

function drawClip(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.09);
  ctx.beginPath();
  ctx.moveTo(-3.6, 15);
  ctx.lineTo(-3.6, 34);
  ctx.arc(0, 34, 3.6, Math.PI, 0, true);
  ctx.lineTo(3.6 + 1.6, 8);
  ctx.arc(-0.4, 8, 5.6, 0, Math.PI, true);
  ctx.lineTo(-7, 37);
  ctx.arc(-0.2, 37, 6.8, Math.PI, 0, true);
  ctx.lineTo(7.6, 14);
  Object.assign(ctx, { lineCap: "round", lineJoin: "round", lineWidth: 2.4, strokeStyle: "#74787d", shadowColor: "rgba(0, 0, 0, .35)", shadowBlur: 2.5 * scale, shadowOffsetX: 1 * scale, shadowOffsetY: 1.5 * scale });
  ctx.stroke();
  Object.assign(ctx, { shadowColor: "transparent", lineWidth: 1, strokeStyle: "#d9dce0" });
  ctx.translate(-0.3, -0.3);
  ctx.stroke();
  ctx.restore();
}

/** Everything but the words. `scale` is the pixel scale of `ctx`: canvas shadows do not follow its transform. */
export function drawPaper(ctx, data, { paper, left, contentWidth, body }, scale) {
  const ink = noteInk(data.color), curl = 40;
  ctx.save();
  paperPath(ctx, paper, curl);
  Object.assign(ctx, { shadowColor: "rgba(0, 0, 0, .3)", shadowBlur: 7 * scale, shadowOffsetY: 3 * scale, fillStyle: data.color });
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();
  const light = ctx.createRadialGradient(paper.x + paper.width - curl, paper.y + paper.height - curl, 0, paper.x + paper.width - curl, paper.y + paper.height - curl, 120);
  light.addColorStop(0, "rgba(255, 255, 255, .5)");
  light.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(paper.x, paper.y, paper.width, paper.height);
  ctx.fillStyle = ink.line;
  for (let row = 0; row <= body.rows; row += 1) ctx.fillRect(left, body.y + row * NOTE_METRICS.bodyLine - 0.5, contentWidth, 1);
  ctx.restore();
  drawCurl(ctx, paper, curl, data.color, scale);
  drawClip(ctx, paper.x + paper.width / 2, 0.5, scale);
}

/** Where the browser puts the baseline in a line box of this height. */
function baseline(ctx, lineHeight) {
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ctx.measureText("Hg");
  return up + (lineHeight - up - down) / 2;
}

/** The box of a checkbox, in the element. */
export function checkboxRect(line, row, body) {
  return "☐☑".includes(line.marker?.[2] || "-") ? { x: body.x + measureNote(line.marker[1], NOTE_FONTS.body), y: body.y + (row + 0.5) * NOTE_METRICS.bodyLine - 7, size: 14 } : null;
}

export function drawWords(ctx, data, { left, title, meta, body }) {
  const m = NOTE_METRICS, ink = noteInk(data.color);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ink.text;
  ctx.font = NOTE_FONTS.title;
  title.lines.forEach((text, row) => ctx.fillText(text, left, title.y + row * m.titleLine + baseline(ctx, m.titleLine)));
  if (meta) {
    ctx.font = NOTE_FONTS.meta;
    if (data.tag) {
      ctx.fillStyle = ink.chip;
      ctx.beginPath();
      ctx.roundRect(left, meta.y, meta.tagWidth, m.metaLine, m.metaLine / 2);
      ctx.fill();
    }
    ctx.fillStyle = ink.muted;
    const y = meta.y + baseline(ctx, m.metaLine);
    if (data.tag) ctx.fillText(data.tag, left + m.tagPad, y);
    ctx.fillText(data.date, left + (data.tag ? meta.tagWidth + m.tagGap : 0), y);
  }
  ctx.font = NOTE_FONTS.body;
  const base = baseline(ctx, m.bodyLine);
  body.lines.forEach((line, row) => {
    const y = body.y + row * m.bodyLine, box = checkboxRect(line, row, body);
    ctx.fillStyle = line.done ? ink.muted : ink.text;
    if (line.marker?.[2] === "•") {
      ctx.fillText(line.text.slice(line.marker[0].length), body.x + ctx.measureText(line.marker[0]).width, y + base);
      ctx.beginPath();
      ctx.arc(body.x + ctx.measureText(line.marker[1]).width + 3, y + m.bodyLine / 2 + 0.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    } else if (!box) ctx.fillText(line.text, body.x + line.x, y + base);
    else {
      const [marker] = line.marker, at = body.x + ctx.measureText(marker).width, rest = line.text.slice(marker.length);
      ctx.fillText(rest, at, y + base);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.size, box.size, 3.5);
      Object.assign(ctx, { lineWidth: 1.4, strokeStyle: ink.muted });
      if (!line.done) ctx.stroke();
      else {
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(box.x + 3.4, box.y + 7.4); ctx.lineTo(box.x + 6, box.y + 10); ctx.lineTo(box.x + 10.8, box.y + 4.4);
        Object.assign(ctx, { lineWidth: 1.8, strokeStyle: data.color, lineCap: "round", lineJoin: "round" });
        ctx.stroke();
      }
    }
    if (line.done) {
      const from = body.x + (line.marker ? ctx.measureText(line.marker[0]).width : line.x);
      ctx.fillRect(from, y + m.bodyLine / 2, ctx.measureText(line.marker ? line.text.slice(line.marker[0].length) : line.text).width, 1.2);
    }
  });
}

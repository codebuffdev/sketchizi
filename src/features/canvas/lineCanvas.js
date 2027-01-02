import { paintBoard, sceneSign } from "./dotCanvas.js";
import { lineColor, lineGridPattern, lineStrength } from "./gridSpotlight.js";

/** Every line that `strength(index)` gives a colour, the faint ones first so that a strong line is never broken by them. */
function drawLines(ctx, place, { step, color, strength }) {
  const { width, height, ratio, scale, toX, toY } = place;
  const thick = Math.max(1, Math.round(ratio));
  const lines = [];
  for (const [to, length, vertical] of [[toX, width, true], [toY, height, false]]) {
    const first = Math.floor((0 - to(0)) / scale / step), last = Math.ceil((length - to(0)) / scale / step);
    for (let index = first; index <= last; index += 1) {
      const share = strength(index);
      if (share > 0.002) lines.push([share, Math.round(to(index * step)) - Math.floor(thick / 2), vertical]);
    }
  }
  for (const [share, at, vertical] of lines.sort((a, b) => a[0] - b[0])) {
    ctx.fillStyle = color(share);
    if (vertical) ctx.fillRect(at, 0, thick, height); else ctx.fillRect(0, at, width, thick);
  }
}

const CELL = 8; // the soft edge is worked out on squares of this many pixels

/** Averages along rows or columns; three rounds of it are as good as a real blur. */
function soften(from, to, count, length, reach, step, next) {
  for (let line = 0; line < count; line += 1) {
    const start = line * next;
    let sum = 0;
    for (let i = -reach; i <= reach; i += 1) sum += from[start + Math.min(Math.max(i, 0), length - 1) * step];
    for (let i = 0; i < length; i += 1) {
      to[start + i * step] = sum / (reach * 2 + 1);
      sum += from[start + Math.min(i + reach + 1, length - 1) * step] - from[start + Math.max(i - reach, 0) * step];
    }
  }
}

/** Leaves only what is near something drawn, with a soft edge that follows the drawing: along an arrow, around a shape. */
function keepNear(ctx, elements, { width, height, ratio, scale, toX, toY }) {
  const cell = CELL * ratio, w = Math.ceil(width / cell), h = Math.ceil(height / cell);
  const mask = document.createElement("canvas");
  mask.width = w; mask.height = h;
  const pen = mask.getContext("2d", { willReadFrequently: true });
  const around = Math.min(Math.max(56 * scale, 36 * ratio), 84 * ratio); // full strength this far out
  pen.lineJoin = "round"; pen.lineCap = "round";
  for (const element of elements) {
    const points = element.points?.length > 1 ? element.points : null;
    const x1 = toX(element.x), y1 = toY(element.y), size = (Math.abs(element.width) + Math.abs(element.height)) * scale + around * 4;
    if (x1 < -size || y1 < -size || x1 > width + size || y1 > height + size) continue;
    pen.setTransform(1 / cell, 0, 0, 1 / cell, 0, 0);
    const [mx, my] = [element.width / 2 * scale, element.height / 2 * scale];
    if (points) {
      pen.translate(x1, y1);
      pen.lineWidth = around * 2;
      const every = Math.max(1, Math.floor(points.length / 60));
      pen.beginPath();
      pen.moveTo(points[0][0] * scale, points[0][1] * scale);
      for (let i = every; i < points.length; i += every) pen.lineTo(points[i][0] * scale, points[i][1] * scale);
      pen.lineTo(points.at(-1)[0] * scale, points.at(-1)[1] * scale);
      pen.stroke();
    } else {
      pen.translate(x1 + mx, y1 + my);
      pen.rotate(element.angle || 0);
      pen.beginPath();
      pen.roundRect(-Math.abs(mx) - around, -Math.abs(my) - around, Math.abs(mx) * 2 + around * 2, Math.abs(my) * 2 + around * 2, around);
      pen.fill();
    }
  }
  const image = pen.getImageData(0, 0, w, h);
  let a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let i = 0; i < a.length; i += 1) a[i] = image.data[i * 4 + 3];
  for (let round = 0; round < 3; round += 1) { soften(a, b, h, w, 4, 1, w); soften(b, a, w, h, 4, w, 1); }
  for (let i = 0; i < a.length; i += 1) image.data[i * 4 + 3] = a[i];
  pen.putImageData(image, 0, 0);
  ctx.globalCompositeOperation = "destination-in";
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, 0, 0, w * cell, h * cell);
  ctx.globalCompositeOperation = "source-over";
}

/**
 * "Focus Grid" and "Local Focus": wide squares everywhere, and small ones in the middle of the screen or around what is drawn.
 * Like the dots they are part of the canvas: they stay where the drawing is at any zoom, one sharp screen pixel wide.
 */
export function paintLines(layer, state, { elements = [], background, near = false }) {
  const { step, fade } = lineGridPattern(state);
  const color = (share) => lineColor(background, share);
  let detail = layer.querySelector(".sketchizi-lines-detail");
  if (!detail) { detail = document.createElement("div"); detail.className = "sketchizi-lines-detail"; layer.append(detail); }
  paintBoard(layer, "sketchizi-lines", layer, state, { look: background, elements, draw: (ctx, place) => drawLines(ctx, place, { step, color, strength: (index) => lineStrength(index, fade, false) }) });
  const drawn = near ? elements.filter((element) => !element.isDeleted) : [];
  paintBoard(detail, "sketchizi-lines-fine", layer, state, { look: `${background} ${near} ${sceneSign(drawn)}`, elements, draw(ctx, place) {
    if (near && !drawn.length) return;
    drawLines(ctx, place, { step, color, strength: (index) => lineStrength(index, fade, true) });
    if (near) keepNear(ctx, drawn, place);
  } });
}

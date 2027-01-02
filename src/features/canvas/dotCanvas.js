import { dotGridPattern } from "./gridSpotlight.js";

/** Filled shapes: the dots lie behind them. Hatched ones let the canvas through, and so its dots. */
const coversDots = (element) => Boolean(element) && !element.isDeleted && element.fillStyle === "solid" && (element.opacity ?? 100) >= 50
  && /^#/.test(element.backgroundColor || "") && !/^#[\da-f]{6}00$/i.test(element.backgroundColor)
  && (["rectangle", "ellipse", "diamond"].includes(element.type) || (element.type === "line" && element.points?.length > 3));

/** The shape's outline as a path around its own middle, in canvas units. */
function outline(ctx, element) {
  const { type, width, height } = element;
  const [x, y, w, h] = [-Math.abs(width) / 2, -Math.abs(height) / 2, Math.abs(width), Math.abs(height)];
  ctx.beginPath();
  if (type === "ellipse") ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (type === "diamond") { ctx.moveTo(0, y); ctx.lineTo(x + w, 0); ctx.lineTo(0, y + h); ctx.lineTo(x, 0); ctx.closePath(); }
  else if (type === "line") {
    const xs = element.points.map((p) => p[0]), ys = element.points.map((p) => p[1]);
    const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    element.points.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p[0] - mid[0], p[1] - mid[1]));
    ctx.closePath();
  } else ctx.roundRect(x, y, w, h, element.roundness ? Math.min(32, Math.min(w, h) * 0.25) : 0);
}

/** Where a shape's middle is, in canvas units. A line starts at its first point, which can be anywhere in its box. */
function middle(element) {
  if (element.type !== "line") return [element.x + element.width / 2, element.y + element.height / 2];
  const xs = element.points.map((p) => p[0]), ys = element.points.map((p) => p[1]);
  return [element.x + (Math.min(...xs) + Math.max(...xs)) / 2, element.y + (Math.min(...ys) + Math.max(...ys)) / 2];
}

const MARGIN = 128; // drawn beyond every edge, so that panning can slide the pattern instead of drawing it again
const painted = new WeakMap(); // what each board shows, and where the canvas was then

/** A short sign for where these elements are and how they look; another one when any of them changed. */
export const sceneSign = (elements) => {
  let hash = 7;
  for (const { x, y, versionNonce } of elements) hash = (Math.imul(hash, 31) + (versionNonce | 0) + Math.round(x * 8) + Math.round(y * 8) * 7919) | 0;
  return `${elements.length} ${hash}`;
};

/**
 * A pattern on a canvas of its own over the drawing. `draw(ctx, place)` runs only when `look` or the zoom changed or the canvas
 * was panned beyond the margin; until then it slides along. Filled shapes are left out of it. All in whole screen pixels.
 */
export function paintBoard(holder, className, size, state, { look, elements, draw }) {
  let board = holder.querySelector(`canvas.${className}`);
  if (!board) { board = document.createElement("canvas"); board.className = className; holder.append(board); }
  const ratio = window.devicePixelRatio || 1;
  if (!size.clientWidth || !size.clientHeight) return;
  const margin = Math.round(MARGIN * ratio);
  const width = Math.ceil(size.clientWidth * ratio) + margin * 2, height = Math.ceil(size.clientHeight * ratio) + margin * 2;
  const zoom = state.zoom?.value ?? state.zoom ?? 1;
  const shapes = elements.filter(coversDots);
  const now = [width, height, ratio, zoom, state.gridModeEnabled ? state.gridSize : "", look, sceneSign(shapes)].join(" ");
  const last = painted.get(board);
  if (last?.look === now) {
    const dx = Math.round((state.scrollX - last.scrollX) * zoom * ratio), dy = Math.round((state.scrollY - last.scrollY) * zoom * ratio);
    if (Math.abs(dx) <= margin && Math.abs(dy) <= margin) { board.style.transform = `translate(${dx / ratio}px, ${dy / ratio}px)`; return; }
  }
  painted.set(board, { look: now, scrollX: state.scrollX, scrollY: state.scrollY });
  board.style.transform = "";

  const ctx = board.getContext("2d");
  if (board.width !== width || board.height !== height) {
    board.width = width; board.height = height;
    Object.assign(board.style, { width: `${width / ratio}px`, height: `${height / ratio}px`, left: `${-margin / ratio}px`, top: `${-margin / ratio}px` });
  } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.clearRect(0, 0, width, height); }
  const scale = zoom * ratio;
  const toX = (x) => margin + (x + state.scrollX) * scale, toY = (y) => margin + (y + state.scrollY) * scale;
  draw(ctx, { width, height, ratio, margin, scale, toX, toY });

  ctx.globalCompositeOperation = "destination-out";
  for (const element of shapes) {
    const [x, y] = middle(element);
    const px = toX(x), py = toY(y);
    const reach = Math.hypot(element.width, element.height) / 2 * scale;
    if (px + reach < 0 || py + reach < 0 || px - reach > width || py - reach > height) continue;
    ctx.setTransform(1, 0, 0, 1, px, py);
    ctx.rotate(element.angle || 0);
    ctx.scale(scale, scale);
    outline(ctx, element);
    ctx.fill();
  }
}

/**
 * The dot pattern, drawn dot by dot on whole screen pixels: every dot is equally sharp and even at any zoom, which a repeated
 * background picture is not. One row is drawn, and that row is repeated.
 */
export function paintDots(layer, state, { elements = [], color }) {
  paintBoard(layer, "sketchizi-dots", layer, state, { look: color, elements, draw(ctx, { width, height, ratio, margin }) {
    const { spacing, dot, offsetX, offsetY } = dotGridPattern(state, ratio);
    const size = Math.round(dot * ratio), step = spacing * ratio;
    const first = (offset) => margin + offset * ratio - Math.ceil(margin / step) * step;
    const row = document.createElement("canvas");
    row.width = width; row.height = size;
    const line = row.getContext("2d");
    line.fillStyle = color;
    for (let x = first(offsetX); x < width; x += step) line.fillRect(Math.round(x), 0, size, size);
    for (let y = first(offsetY); y < height; y += step) ctx.drawImage(row, 0, Math.round(y));
  } });
}

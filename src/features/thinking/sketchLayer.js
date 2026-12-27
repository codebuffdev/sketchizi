// Thinking Board: free-form sketch layer (ink strokes, floating text, sticky notes). Pure data, no React, no DOM.
//
// These ride on the board next to cards: `board.strokes` and `board.texts`. Every function is immutable and returns
// the same reference when nothing changed, so the board's undo history keeps working unchanged.

/**
 * @typedef {"pen"|"highlighter"} StrokeKind
 * @typedef {{ id: string, kind: StrokeKind, color: string, width: number, points: number[][],
 *   x: number, y: number, w: number, h: number, createdAt: string }} InkStroke   points are [x, y] in world space
 * @typedef {"text"|"sticky"} TextStyle
 * @typedef {{ id: string, style: TextStyle, text: string, x: number, y: number, width: number, height: number,
 *   size: "s"|"m"|"l", color: string, createdAt: string, updatedAt: string }} BoardText
 */

export const INK_COLORS = Object.freeze(["#E2E8F0", "#F87171", "#FBBF24", "#34D399", "#60A5FA", "#C084FC"]);
export const INK_COLORS_LIGHT = Object.freeze(["#1E293B", "#DC2626", "#D97706", "#059669", "#2563EB", "#9333EA"]);
export const HIGHLIGHTER_COLORS = Object.freeze(["#FDE047", "#86EFAC", "#7DD3FC", "#F9A8D4", "#FDBA74", "#C4B5FD"]);
export const INK_WIDTHS = Object.freeze({ pen: [2, 4, 8], highlighter: [14, 22, 32] });
export const STICKY_COLORS = Object.freeze({ yellow: "#FEF08A", pink: "#FBCFE8", blue: "#BAE6FD", green: "#BBF7D0", orange: "#FED7AA", violet: "#DDD6FE" });
export const STICKY_COLOR_IDS = Object.freeze(Object.keys(STICKY_COLORS));
export const TEXT_SIZES = Object.freeze({ s: 15, m: 22, l: 34 });
/** The fonts to choose from. Text written when "Sans" was offered keeps it (`sans` is still read, just not listed). */
export const TEXT_FONTS = Object.freeze({ grotesk: "Space Grotesk", kalam: "Kalam" });
export const DEFAULT_TEXT_FONT = "grotesk";
export const STICKY_SIZE = 176;
export const MAX_STROKES = 3000;
export const MAX_POINTS = 2000;
export const MAX_TEXTS = 1000;
const MAX_TEXT_LENGTH = 2000;

const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);
const round = (value) => Math.round(value * 10) / 10;
const isoNow = (now) => new Date(now).toISOString();
const touch = (board, now) => ({ ...board, updatedAt: isoNow(now) });
const HEX = /^#[0-9a-f]{6}$/i;

let counter = 0;
export function sketchId(prefix, now = Date.now(), random = Math.random) {
  counter = (counter + 1) % 1_000_000;
  return `${prefix}_${now.toString(36)}${counter.toString(36)}${Math.floor(random() * 36 ** 3).toString(36).padStart(3, "0")}`;
}

export const isStrokeId = (id) => typeof id === "string" && id.startsWith("ink_");
export const isTextId = (id) => typeof id === "string" && id.startsWith("txt_");
export const isSketchId = (id) => isStrokeId(id) || isTextId(id);

// ---------------------------------------------------------------------------------------------------------
// geometry

function bbox(points) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax; const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function perpendicular(p, a, b) { return distToSegment(p[0], p[1], a[0], a[1], b[0], b[1]); }

/** Ramer-Douglas-Peucker. Keeps the stroke's shape while dropping the jitter of raw pointer samples. */
export function simplifyPoints(points, tolerance = 0.6) {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length);
  keep[0] = 1; keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let index = -1; let max = tolerance;
    for (let i = first + 1; i < last; i += 1) {
      const d = perpendicular(points[i], points[first], points[last]);
      if (d > max) { max = d; index = i; }
    }
    if (index !== -1) { keep[index] = 1; stack.push([first, index], [index, last]); }
  }
  return points.filter((_, i) => keep[i]);
}

/** Smooth SVG path through the points (quadratic curves via midpoints). A single tap draws a dot. */
export function strokePath(points) {
  if (!points.length) return "";
  const [x0, y0] = points[0];
  if (points.length === 1) return `M${x0} ${y0}l0.01 0`;
  if (points.length === 2) return `M${x0} ${y0}L${points[1][0]} ${points[1][1]}`;
  let d = `M${x0} ${y0}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${x} ${y} ${round((x + nx) / 2)} ${round((y + ny) / 2)}`;
  }
  const [lx, ly] = points[points.length - 1];
  return `${d}L${lx} ${ly}`;
}

/** True when the point is within `radius` of the stroke's centre line, counting the stroke's own thickness. */
export function strokeHit(stroke, x, y, radius) {
  const reach = radius + stroke.width / 2;
  if (x < stroke.x - reach || x > stroke.x + stroke.w + reach || y < stroke.y - reach || y > stroke.y + stroke.h + reach) return false;
  const pts = stroke.points;
  if (pts.length === 1) return Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach;
  for (let i = 1; i < pts.length; i += 1) {
    if (distToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= reach) return true;
  }
  return false;
}

const rectsOverlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

// ---------------------------------------------------------------------------------------------------------
// normalise (load)

function normalizeStroke(raw, now) {
  if (!raw || typeof raw.id !== "string" || !isStrokeId(raw.id) || !Array.isArray(raw.points)) return null;
  const points = raw.points
    .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .slice(0, MAX_POINTS)
    .map(([x, y]) => [round(x), round(y)]);
  if (!points.length) return null;
  const kind = raw.kind === "highlighter" ? "highlighter" : "pen";
  return {
    id: raw.id,
    kind,
    color: HEX.test(raw.color) ? raw.color : (kind === "highlighter" ? HIGHLIGHTER_COLORS[0] : INK_COLORS[0]),
    width: Math.max(1, Math.min(48, finite(raw.width, kind === "highlighter" ? 22 : 4))),
    points,
    ...bbox(points),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : isoNow(now),
  };
}

function normalizeText(raw, now) {
  if (!raw || typeof raw.id !== "string" || !isTextId(raw.id)) return null;
  const style = raw.style === "sticky" ? "sticky" : "text";
  return {
    id: raw.id,
    style,
    text: typeof raw.text === "string" ? raw.text.slice(0, MAX_TEXT_LENGTH) : "",
    x: finite(raw.x, 0),
    y: finite(raw.y, 0),
    width: Math.max(40, Math.min(1200, finite(raw.width, style === "sticky" ? STICKY_SIZE : 220))),
    height: Math.max(20, Math.min(2000, finite(raw.height, style === "sticky" ? STICKY_SIZE : 32))),
    size: TEXT_SIZES[raw.size] ? raw.size : "m",
    font: Object.hasOwn(TEXT_FONTS, raw.font) || raw.font === "sans" ? raw.font : (style === "sticky" ? "kalam" : DEFAULT_TEXT_FONT),
    color: style === "sticky"
      ? (STICKY_COLORS[raw.color] ? raw.color : "yellow")
      : (HEX.test(raw.color) ? raw.color : ""),
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : isoNow(now),
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : isoNow(now),
  };
}

function dedupe(list) {
  const seen = new Set();
  return list.filter((item) => item && !seen.has(item.id) && seen.add(item.id));
}

export function normalizeStrokes(raw, now = Date.now()) {
  return dedupe((Array.isArray(raw) ? raw : []).slice(0, MAX_STROKES).map((s) => normalizeStroke(s, now)));
}

export function normalizeTexts(raw, now = Date.now()) {
  return dedupe((Array.isArray(raw) ? raw : []).slice(0, MAX_TEXTS).map((t) => normalizeText(t, now)));
}

// ---------------------------------------------------------------------------------------------------------
// ink

/** Adds a finished stroke. Raw pointer samples are simplified and rounded so boards stay small enough to sync. */
export function addStroke(board, { points, kind = "pen", color, width }, now = Date.now()) {
  const strokes = board.strokes || [];
  if (!Array.isArray(points) || !points.length || strokes.length >= MAX_STROKES) return { board, stroke: null };
  const clean = simplifyPoints(points.map(([x, y]) => [round(x), round(y)]), kind === "highlighter" ? 1.2 : 0.6).slice(0, MAX_POINTS);
  const stroke = normalizeStroke({ id: sketchId("ink", now), kind, color, width, points: clean, createdAt: isoNow(now) }, now);
  if (!stroke) return { board, stroke: null };
  return { board: touch({ ...board, strokes: [...strokes, stroke] }, now), stroke };
}

/** Eraser: removes every stroke passing within `radius` of the point. Returns the same board when nothing was hit. */
export function eraseStrokesAt(board, x, y, radius, now = Date.now()) {
  const strokes = board.strokes || [];
  const kept = strokes.filter((stroke) => !strokeHit(stroke, x, y, radius));
  return kept.length === strokes.length ? board : touch({ ...board, strokes: kept }, now);
}

// ---------------------------------------------------------------------------------------------------------
// text + stickies

export function addText(board, { x, y, style = "text", text = "", size = "m", font, color } = {}, now = Date.now()) {
  const texts = board.texts || [];
  if (texts.length >= MAX_TEXTS) return { board, text: null };
  const item = normalizeText({
    id: sketchId("txt", now), style, text, size, font, color,
    x, y, width: style === "sticky" ? STICKY_SIZE : 220, height: style === "sticky" ? STICKY_SIZE : TEXT_SIZES[size] * 1.5,
    createdAt: isoNow(now), updatedAt: isoNow(now),
  }, now);
  return { board: touch({ ...board, texts: [...texts, item] }, now), text: item };
}

export function updateText(board, id, patch, now = Date.now()) {
  const texts = board.texts || [];
  const current = texts.find((t) => t.id === id);
  if (!current) return board;
  const next = normalizeText({ ...current, ...patch, id, updatedAt: isoNow(now) }, now);
  const changed = Object.keys(patch).some((key) => next[key] !== current[key]);
  if (!changed) return board;
  return touch({ ...board, texts: texts.map((t) => (t.id === id ? next : t)) }, now);
}

/** Empty plain text labels are noise: drop them when editing ends. Empty stickies stay (an empty sticky is a prompt). */
export function pruneEmptyText(board, id, now = Date.now()) {
  const item = (board.texts || []).find((t) => t.id === id);
  if (!item || item.style !== "text" || item.text.trim()) return board;
  return touch({ ...board, texts: board.texts.filter((t) => t.id !== id) }, now);
}

// ---------------------------------------------------------------------------------------------------------
// selection helpers shared with cards

export function moveSketchItems(board, ids, dx, dy, now = Date.now()) {
  if (!dx && !dy) return board;
  const set = new Set(ids);
  const strokes = board.strokes || [];
  const texts = board.texts || [];
  const hitsStroke = strokes.some((s) => set.has(s.id));
  const hitsText = texts.some((t) => set.has(t.id));
  if (!hitsStroke && !hitsText) return board;
  return touch({
    ...board,
    strokes: hitsStroke ? strokes.map((s) => (set.has(s.id)
      ? { ...s, x: round(s.x + dx), y: round(s.y + dy), points: s.points.map(([x, y]) => [round(x + dx), round(y + dy)]) }
      : s)) : strokes,
    texts: hitsText ? texts.map((t) => (set.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t)) : texts,
  }, now);
}

export function deleteSketchItems(board, ids, now = Date.now()) {
  const set = new Set(ids);
  const strokes = board.strokes || [];
  const texts = board.texts || [];
  const keptStrokes = strokes.filter((s) => !set.has(s.id));
  const keptTexts = texts.filter((t) => !set.has(t.id));
  if (keptStrokes.length === strokes.length && keptTexts.length === texts.length) return board;
  return touch({ ...board, strokes: keptStrokes, texts: keptTexts }, now);
}

export function duplicateSketchItems(board, ids, offset = 24, now = Date.now()) {
  const set = new Set(ids);
  const strokeCopies = (board.strokes || []).filter((s) => set.has(s.id)).map((s) => ({
    ...s, id: sketchId("ink", now), x: s.x + offset, y: s.y + offset, points: s.points.map(([x, y]) => [x + offset, y + offset]),
  }));
  const textCopies = (board.texts || []).filter((t) => set.has(t.id)).map((t) => ({
    ...t, id: sketchId("txt", now), x: t.x + offset, y: t.y + offset, createdAt: isoNow(now), updatedAt: isoNow(now),
  }));
  if (!strokeCopies.length && !textCopies.length) return { board, ids: [] };
  return {
    board: touch({ ...board, strokes: [...(board.strokes || []), ...strokeCopies], texts: [...(board.texts || []), ...textCopies] }, now),
    ids: [...strokeCopies, ...textCopies].map((item) => item.id),
  };
}

/** Ids of strokes and texts touching a world-space rectangle (box select). */
export function sketchItemsInRect(board, rect) {
  const r = { x: rect.left, y: rect.top, w: rect.right - rect.left, h: rect.bottom - rect.top };
  const ids = [];
  for (const s of board.strokes || []) if (rectsOverlap(r, s)) ids.push(s.id);
  for (const t of board.texts || []) if (rectsOverlap(r, { x: t.x, y: t.y, w: t.width, h: t.height })) ids.push(t.id);
  return ids;
}

/** World rects for fit-to-content. */
export function sketchRects(board) {
  return [
    ...(board.strokes || []).map((s) => ({ x: s.x - s.width / 2, y: s.y - s.width / 2, w: s.w + s.width, h: s.h + s.width })),
    ...(board.texts || []).map((t) => ({ x: t.x, y: t.y, w: t.width, h: t.height })),
  ];
}

/** Sticky colour -> nearest semantic card type, so a promoted sticky keeps its meaning. */
const STICKY_TO_TYPE = { yellow: "note", orange: "question", pink: "question", green: "insight", blue: "note", violet: "hypothesis" };

/** First line becomes the card title, the rest its body. Returns the card input for `addCard`. */
export function stickyToCardInput(item) {
  const lines = item.text.split("\n");
  const title = (lines.shift() || "").trim().slice(0, 120);
  return {
    x: item.x, y: item.y, title, body: lines.join("\n").trim(),
    type: item.style === "sticky" ? (STICKY_TO_TYPE[item.color] || "note") : "note",
  };
}

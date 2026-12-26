// What the Docker Compose and Kubernetes diagrams are drawn with: one hand-written font, cards, boxes, arrows.
// Colours are the light ones; the canvas itself turns them dark in dark mode.

export const DIAGRAM_FONT = 4; // Kalam, the app's own font
export const INK = "#1e293b";
export const MUTED = "#55647a";
/** Kinds of cards: [line, fill]. */
export const TONES = Object.freeze({
  entry: ["#7c3aed", "#f6f1ff"], service: ["#0e7490", "#ecfafd"], workload: ["#2563eb", "#eff5ff"], config: ["#b45309", "#fff8ec"],
  storage: ["#15803d", "#effaf2"], access: ["#be185d", "#fdf2f7"], other: ["#475569", "#f5f7fa"],
});

let context;
/** Width of a line of text in the diagram's font; a good guess where there is no canvas (tests). */
export function measureText(text, size) {
  if (context === undefined) context = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  if (!context) return String(text).length * size * 0.5;
  context.font = `${size}px Kalam, cursive`;
  return context.measureText(String(text)).width;
}

/** The text, shortened with "…" to fit the width. */
export function fitText(text, size, width, measure = measureText) {
  const value = String(text ?? "");
  if (measure(value, size) <= width) return value;
  let end = value.length;
  while (end > 1 && measure(`${value.slice(0, end)}…`, size) > width) end -= 1;
  return `${value.slice(0, end).trimEnd()}…`;
}

/** An image name without registry and digest: "ghcr.io/me/shop/api:2.1" → "api:2.1". */
export const shortImage = (image) => String(image || "").split("@")[0].split("/").pop();

export function textPart(x, y, text, fontSize, strokeColor, extra = {}) {
  return { type: "text", x, y, text, fontSize, fontFamily: DIAGRAM_FONT, strokeColor, textAlign: "left", verticalAlign: "top", ...extra };
}

export function cardPart(rect, tone, extra = {}) {
  const [line, fill] = TONES[tone];
  return {
    type: "rectangle", x: rect.x, y: rect.y, width: rect.width, height: rect.height, strokeColor: line, backgroundColor: fill,
    fillStyle: "solid", strokeWidth: 1.5, roughness: 0, roundness: { type: 3, value: 14 }, ...extra,
  };
}

/** The frame around a namespace or a project. Only its line can be grabbed, so that cards inside can be selected together. */
export function boxPart(rect, color, extra = {}) {
  return {
    type: "rectangle", x: rect.x, y: rect.y, width: rect.width, height: rect.height, strokeColor: color, backgroundColor: "transparent",
    fillStyle: "solid", strokeStyle: "solid", strokeWidth: 2, roughness: 0, roundness: { type: 3, value: 22 }, ...extra,
  };
}

/** An arrow along a path of points, tied to two elements. The ties themselves are made by attachArrows() afterwards. */
export function arrowPart(id, path, color, { dashed = false, extra = {} } = {}) {
  const [x, y] = path[0];
  const points = path.map(([px, py]) => [px - x, py - y]);
  return {
    id, type: "arrow", x, y, points, width: Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0])),
    height: Math.max(...points.map((p) => p[1])) - Math.min(...points.map((p) => p[1])), strokeColor: color, strokeWidth: 1.5,
    strokeStyle: dashed ? "dashed" : "solid", roughness: 0, roundness: null, endArrowhead: "triangle", ...extra,
  };
}

/** Ties finished arrows to their cards, so that they follow when a card is moved. `ties`: [{ id, from, to }]. Returns new elements. */
export function attachArrows(source, ties) {
  const tied = new Set(ties.flatMap((tie) => [tie.id, tie.from, tie.to]));
  const elements = source.map((element) => (tied.has(element.id) ? { ...element, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() } : element));
  const byId = new Map(elements.map((element) => [element.id, element]));
  for (const { id, from, to } of ties) {
    const [arrow, start, end] = [byId.get(id), byId.get(from), byId.get(to)];
    if (!arrow || !start || !end) continue;
    const at = (element, [px, py]) => [(arrow.x + px - element.x) / element.width, (arrow.y + py - element.y) / element.height];
    arrow.startBinding = { elementId: from, fixedPoint: at(start, arrow.points[0]), mode: "orbit" };
    arrow.endBinding = { elementId: to, fixedPoint: at(end, arrow.points[arrow.points.length - 1]), mode: "orbit" };
    for (const element of [start, end]) {
      element.boundElements = [...(element.boundElements || []).filter((bound) => bound.id !== id), { id, type: "arrow" }];
    }
  }
  return elements;
}

/** A picture with only a viewBox gets its size from it. The canvas does the same; an export without it cuts the picture off. */
export const withSvgSize = (svg) => svg.replace(/<svg\b[^>]*>/, (tag) => {
  const [, width, height] = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/) || [];
  return !width || /\s(?:width|height)\s*=/.test(tag) ? tag : tag.replace("<svg", `<svg width="${width}" height="${height}"`);
});

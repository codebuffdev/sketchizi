/**
 * Stamps: small review marks placed with one click. Like the preset shapes they are ordinary Excalidraw elements
 * (grouped), so they save, sync, export and undo like anything drawn by hand.
 */
export const STAMP_KINDS = Object.freeze(["check", "cross", "question", "star", "number"]);
export const STAMP_SIZE = 36;
export const STAMP_KEY = "sketchiziStamp";

const TOOL_PREFIX = "sketchizi-stamp-";
export const stampToolId = (kind) => `${TOOL_PREFIX}${kind}`;

/** Stamp kind of a tool id ("sketchizi-stamp-check") or of an Excalidraw `activeTool`, or null. */
export function stampKindOfTool(tool) {
  const id = String((typeof tool === "string" ? tool : tool?.type === "custom" && tool.customType) || "").toLowerCase();
  const kind = id.startsWith(TOOL_PREFIX) ? id.slice(TOOL_PREFIX.length) : null;
  return STAMP_KINDS.includes(kind) ? kind : null;
}

// Medium tones: the dark theme mirrors lightness, so these stay recognisable in both.
export const STAMP_FILL = Object.freeze({ check: "#2f9e44", cross: "#e03131", question: "#7048e8", star: "#f76707", number: "#1971c2" });
/** The colors offered for a stamp; any other one can be picked as well. */
export const STAMP_COLORS = Object.freeze([["#1971c2", "Blue"], ["#7048e8", "Purple"], ["#d6336c", "Pink"], ["#e03131", "Red"], ["#f76707", "Orange"], ["#2f9e44", "Green"], ["#1e1e1e", "Black"]]);
const MARK_KEY = "sketchiziStampMark";

/** What is written on the stamp: white, or black on a pale color. */
export function stampMarkColor(fill) {
  const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(String(fill).slice(at, at + 2), 16));
  return red * 0.299 + green * 0.587 + blue * 0.114 > 175 ? "#1e1e1e" : "#ffffff";
}
// Polylines in a 1 x 1 box. The cross is one stroke that runs back through its middle.
const MARKS = Object.freeze({
  check: [[0.275, 0.52], [0.435, 0.68], [0.735, 0.35]],
  cross: [[0.325, 0.325], [0.675, 0.675], [0.5, 0.5], [0.675, 0.325], [0.325, 0.675]],
  // The hook of the question mark: an arc over the top, then down to the middle. Its dot is a disc of its own.
  question: [...Array.from({ length: 13 }, (_, index) => {
    const angle = -Math.PI * 0.97 + (index * Math.PI * 1.27) / 12;
    return [0.5 + 0.16 * Math.cos(angle), 0.375 + 0.155 * Math.sin(angle)];
  }), [0.515, 0.535], [0.5, 0.6]],
  star: Array.from({ length: 11 }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 ? 0.235 : 0.48;
    return [0.5 + radius * Math.cos(angle), 0.525 + radius * Math.sin(angle)];
  }),
});

const QUESTION_DOT = Object.freeze({ x: 0.5, y: 0.755, radius: 0.045 });

/** Numbered dots count on from the highest one on the canvas. */
export function nextStampNumber(elements = []) {
  const used = elements.filter((element) => element?.type === "text" && !element.isDeleted && element.customData?.[STAMP_KEY] === "number")
    .map((element) => Number.parseInt(element.text, 10)).filter(Number.isFinite);
  return Math.max(0, ...used) + 1;
}

/** Skeletons of one stamp centred on (cx, cy). */
export function buildStampSkeleton(kind, { cx = 0, cy = 0, size = STAMP_SIZE, number = 1, fill = STAMP_FILL[kind] } = {}) {
  if (!STAMP_KINDS.includes(kind)) return [];
  const [left, top] = [cx - size / 2, cy - size / 2];
  const ink = stampMarkColor(fill);
  const base = { fillStyle: "solid", strokeStyle: "solid", roughness: 0, opacity: 100, customData: { [STAMP_KEY]: kind } };
  const mark = (points, look) => {
    const [x, y] = points[0].map((value) => value * size);
    return { ...base, type: "line", x: left + x, y: top + y, points: points.map(([px, py]) => [px * size - x, py * size - y]), backgroundColor: "transparent", ...look };
  };
  if (kind === "star") return [mark(MARKS.star, { strokeColor: fill, backgroundColor: fill, strokeWidth: 2.5, customData: { ...base.customData, presetShape: "star" } })];
  const badge = { ...base, type: "rectangle", x: left, y: top, width: size, height: size, roundness: { type: 3 }, strokeColor: fill, backgroundColor: fill, strokeWidth: 1 };
  const dot = size * QUESTION_DOT.radius * 2;
  if (MARKS[kind]) return [badge, mark(MARKS[kind], { strokeColor: ink, strokeWidth: 4 }), ...(kind !== "question" ? [] : [
    { ...badge, type: "ellipse", roundness: null, customData: { ...base.customData, [MARK_KEY]: true }, x: left + size * QUESTION_DOT.x - dot / 2, y: top + size * QUESTION_DOT.y - dot / 2, width: dot, height: dot, strokeColor: ink, backgroundColor: ink },
  ])];
  const text = String(number);
  return [badge, {
    ...base, type: "text", x: cx, y: cy - size * 0.01, text, fontFamily: 7, textAlign: "center", verticalAlign: "middle", strokeColor: ink, backgroundColor: "transparent",
    fontSize: Math.round(size * (text.length > 2 ? 0.44 : text.length > 1 ? 0.6 : 0.74)),
  }];
}

export const stampKindOf = (element) => (STAMP_KINDS.includes(element?.customData?.[STAMP_KEY]) ? element.customData[STAMP_KEY] : null);
const isMark = (element) => element.type === "text" || (element.type === "line" && stampKindOf(element) !== "star") || Boolean(element.customData[MARK_KEY]);
/** The color of the stamp an element belongs to, or null for what is written on it. */
export const stampFillOf = (element) => (stampKindOf(element) && !isMark(element) ? element.backgroundColor : null);

/** The new colors of one element of a stamp: what is written on it stays readable. */
export function stampColorPatch(element, fill) {
  if (!isMark(element)) return { strokeColor: fill, backgroundColor: fill };
  const ink = stampMarkColor(fill);
  return element.backgroundColor === "transparent" ? { strokeColor: ink } : { strokeColor: ink, backgroundColor: ink };
}

const outline = (points) => `M${points.map(([x, y]) => `${(x * 32 + 1).toFixed(1)} ${(y * 32 + 1).toFixed(1)}`).join("L")}`;

/** A stamp as the inside of a 34 x 34 SVG: for the pointer and for the dock menu. */
export function stampSvg(kind, { number = 1, fill = STAMP_FILL[kind], mark = stampMarkColor(fill) } = {}) {
  const line = (points, look) => `<path d="${outline(points)}" stroke-linecap="round" stroke-linejoin="round" ${look}/>`;
  if (kind === "star") return line(MARKS.star, `fill="${fill}" stroke="${fill}" stroke-width="2.5"`);
  const disc = (x, y, radius, color) => `<circle cx="${x * 32 + 1}" cy="${y * 32 + 1}" r="${radius * 32}" fill="${color}" stroke="none"/>`;
  const text = String(number);
  const inside = MARKS[kind] ? line(MARKS[kind], `fill="none" stroke="${mark}" stroke-width="3.6"`) + (kind === "question" ? disc(QUESTION_DOT.x, QUESTION_DOT.y, QUESTION_DOT.radius + 0.012, mark) : "")
    : `<text x="17" y="${text.length > 1 ? 22.5 : 24}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-weight="700" font-size="${text.length > 1 ? 16 : 20}" fill="${mark}" stroke="none">${text}</text>`;
  return `<rect x="1" y="1" width="32" height="32" rx="8" fill="${fill}" stroke="none"/>${inside}`;
}

/** CSS cursor that shows the stamp about to be placed. */
export function stampCursor(kind, look = {}) {
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34">${stampSvg(kind, look)}</svg>`)}") 17 17, crosshair`;
}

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
const FILL = Object.freeze({ check: "#2f9e44", cross: "#e03131", question: "#7048e8", star: "#f59f00", number: "#1971c2" });
// Polylines in a 1 x 1 box. The cross is one stroke that runs back through its middle.
const MARKS = Object.freeze({
  check: [[0.29, 0.52], [0.44, 0.67], [0.72, 0.36]],
  cross: [[0.34, 0.34], [0.66, 0.66], [0.5, 0.5], [0.66, 0.34], [0.34, 0.66]],
  star: Array.from({ length: 11 }, (_, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    const radius = index % 2 ? 0.215 : 0.5;
    return [0.5 + radius * Math.cos(angle), 0.525 + radius * Math.sin(angle)];
  }),
});

/** Numbered dots count on from the highest one on the canvas. */
export function nextStampNumber(elements = []) {
  const used = elements.filter((element) => element?.type === "text" && !element.isDeleted && element.customData?.[STAMP_KEY] === "number")
    .map((element) => Number.parseInt(element.text, 10)).filter(Number.isFinite);
  return Math.max(0, ...used) + 1;
}

/** Skeletons of one stamp centred on (cx, cy). */
export function buildStampSkeleton(kind, { cx = 0, cy = 0, size = STAMP_SIZE, number = 1 } = {}) {
  if (!STAMP_KINDS.includes(kind)) return [];
  const [left, top] = [cx - size / 2, cy - size / 2];
  const base = { fillStyle: "solid", strokeStyle: "solid", roughness: 0, opacity: 100, customData: { [STAMP_KEY]: kind } };
  const mark = (points, look) => {
    const [x, y] = points[0].map((value) => value * size);
    return { ...base, type: "line", x: left + x, y: top + y, points: points.map(([px, py]) => [px * size - x, py * size - y]), backgroundColor: "transparent", ...look };
  };
  if (kind === "star") return [mark(MARKS.star, { strokeColor: "#d97706", backgroundColor: FILL.star, strokeWidth: 1, customData: { ...base.customData, presetShape: "star" } })];
  const disc = { ...base, type: "ellipse", x: left, y: top, width: size, height: size, strokeColor: FILL[kind], backgroundColor: FILL[kind], strokeWidth: 1 };
  if (MARKS[kind]) return [disc, mark(MARKS[kind], { strokeColor: "#ffffff", strokeWidth: 3 })];
  const text = kind === "number" ? String(number) : "?";
  return [disc, {
    ...base, type: "text", x: cx, y: cy + size * 0.03, text, fontFamily: 2, textAlign: "center", verticalAlign: "middle", strokeColor: "#ffffff", backgroundColor: "transparent",
    fontSize: Math.round(size * (text.length > 2 ? 0.4 : text.length > 1 ? 0.5 : 0.58)),
  }];
}

const outline = (points) => `M${points.map(([x, y]) => `${(x * 32 + 1).toFixed(1)} ${(y * 32 + 1).toFixed(1)}`).join("L")}`;

/** CSS cursor that shows the stamp about to be placed. */
export function stampCursor(kind, number = 1) {
  const disc = `<circle cx="17" cy="17" r="16" fill="${FILL[kind]}" stroke="#fff" stroke-width="1"/>`;
  const label = (text) => `<text x="17" y="${text.length > 1 ? 22.5 : 23.5}" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="${text.length > 1 ? 15 : 19}" fill="#fff">${text}</text>`;
  const body = kind === "star" ? `<path d="${outline(MARKS.star)}Z" fill="${FILL.star}" stroke="#d97706"/>`
    : disc + (MARKS[kind] ? `<path d="${outline(MARKS[kind])}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` : label(kind === "number" ? String(number) : "?"));
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34">${body}</svg>`)}") 17 17, crosshair`;
}

/**
 * Preset dock shapes as plain Excalidraw element skeletons.
 *
 * Everything here is standard `line` / `ellipse` / `rectangle` JSON: it
 * persists, exports and syncs like any hand-drawn element. No custom element
 * types and no Excalidraw internals.
 *
 * Lines are closed by repeating the first point. `backgroundColor` is
 * transparent by default; fill is applied from the properties panel (whether a
 * closed `line` renders a fill depends on the pinned Excalidraw build).
 */

import { stampKindOfTool } from "./stamps.js";

export const PRESET_DEFAULT_SIZE = Object.freeze({ width: 160, height: 140 });

const NOTE_SIZE = Object.freeze({ width: 200, height: 200 });
export const presetDefaultSize = (kind) => (kind === "sticky-note" ? NOTE_SIZE : PRESET_DEFAULT_SIZE);

const INK = "#1e1e1e";
/** Paper colors of a sticky note. The first one is what a new canvas starts with. */
export const NOTE_COLORS = Object.freeze([["#ffdf6b", "Yellow"], ["#fcc2d7", "Pink"], ["#b2f2bb", "Green"], ["#a5d8ff", "Blue"], ["#ffd8a8", "Orange"], ["#d0bfff", "Purple"]]);

const lineBase = (x, y, points, extra = {}) => ({
  type: "line",
  x,
  y,
  points,
  strokeColor: INK,
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  roughness: 1,
  opacity: 100,
  ...extra,
});

// Marks a line as the outline of a finished shape: it is moved, resized and rotated, never bent point by point.
const rigid = (kind) => ({ customData: { presetShape: kind } });

const lidBase = Object.freeze({
  type: "ellipse", strokeColor: INK, backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, roughness: 1, opacity: 100,
});

const DRUM_ARC_STEPS = 16;

const arcPoints = (cx, cy, rx, ry, from, to, steps) => Array.from({ length: steps + 1 }, (_, step) => {
  const angle = from + ((to - from) * step) / steps;
  return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)];
});

/** Closed outline from any points, stretched to fill w x h exactly and starting at its own first point. */
function fitted(points, w, h) {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  const placed = points.map(([x, y]) => [((x - left) / width) * w, ((y - top) / height) * h]);
  return [...placed, placed[0]];
}

// The outer edge of overlapping puffs, seen from the middle of the cloud, on a flat base.
const CLOUD = (() => {
  const puffs = [[0.19, 0.6, 0.18], [0.4, 0.4, 0.23], [0.66, 0.44, 0.19], [0.83, 0.61, 0.17], [0.5, 0.62, 0.2]];
  const steps = 96;
  return Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * 2 * Math.PI;
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const reach = Math.max(...puffs.map(([x, y, r]) => {
      const [ox, oy] = [x - 0.5, y - 0.6];
      const along = ox * dx + oy * dy;
      const inside = r * r - (ox * ox + oy * oy - along * along);
      return inside < 0 ? 0 : along + Math.sqrt(inside);
    }));
    const toBase = dy > 0 ? 0.17 / dy : Infinity;
    return toBase * Math.abs(dx) < 0.32 ? [0.5 + dx * toBase, 0.77] : [0.5 + dx * reach, Math.min(0.77, 0.6 + dy * reach)];
  });
})();

/** Closed point lists in local (0,0)-based coordinates. */
export function presetPoints(kind, w, h) {
  switch (kind) {
    case "triangle":
      // Apex above the origin line, so the bounding box spans y = -h .. 0.
      return [[0, 0], [w / 2, -h], [w, 0], [0, 0]];
    case "hexagon":
      return [[w * 0.25, 0], [w * 0.75, 0], [w, h * 0.5], [w * 0.75, h], [w * 0.25, h], [0, h * 0.5], [w * 0.25, 0]];
    case "funnel":
      return [[0, 0], [w, 0], [w * 0.62, h * 0.56], [w * 0.62, h * 0.92], [w * 0.38, h], [w * 0.38, h * 0.56], [0, 0]];
    case "cylinder-body": {
      // From the left end of the lid: down, around the bottom, up, and back along the front edge of the lid. Closed, so
      // a fill covers the whole drum. The origin is the first point.
      const ry = cylinderCapRadius(h);
      const arc = (y, from, to) => Array.from({ length: DRUM_ARC_STEPS + 1 }, (_, step) => {
        const angle = from + ((to - from) * step) / DRUM_ARC_STEPS;
        return [(w / 2) * (1 + Math.cos(angle)), y + ry * Math.sin(angle)];
      });
      return [[0, 0], ...arc(h - 2 * ry, Math.PI, 0), ...arc(0, 0, Math.PI).slice(0, -1), [0, 0]];
    }
    case "queue-body": {
      // The same drum lying on its side: its lid is the ellipse on the right.
      const rx = cylinderCapRadius(w);
      return [[w - rx, 0], [rx, 0], ...arcPoints(rx, h / 2, rx, h / 2, -Math.PI / 2, -1.5 * Math.PI, DRUM_ARC_STEPS).slice(1), [w - rx, h],
        ...arcPoints(w - rx, h / 2, rx, h / 2, Math.PI / 2, 1.5 * Math.PI, DRUM_ARC_STEPS).slice(1, -1), [w - rx, 0]];
    }
    case "cloud":
      return fitted(CLOUD, w, h);
    case "document": {
      const wave = Array.from({ length: 25 }, (_, step) => [1 - step / 24, 0.88 + 0.12 * Math.sin((step / 24) * 2 * Math.PI)]);
      return fitted([[0, 0], [1, 0], ...wave], w, h);
    }
    case "speech-bubble": {
      const bottom = h * 0.78;
      const r = Math.min(24, w * 0.18, bottom * 0.3);
      const corner = (x, y, from) => arcPoints(x, y, r, r, from, from + Math.PI / 2, 6);
      return fitted([...corner(w - r, r, -Math.PI / 2), ...corner(w - r, bottom - r, 0), [w * 0.44, bottom], [w * 0.22, h], [w * 0.25, bottom],
        ...corner(r, bottom - r, Math.PI / 2), ...corner(r, r, Math.PI)], w, h);
    }
    case "person-body":
      return fitted([...arcPoints(0.5, 1, 0.5, 1, -Math.PI, 0, 28)], w, h);
    default:
      return null;
  }
}

export const cylinderCapRadius = (h) => Math.min(h / 2, Math.max(8, Math.round(h * 0.14)));

/**
 * Skeletons for one preset centred on (cx, cy). `groupId` is required for the
 * two-element shapes and is attached by the inserter after conversion.
 */
export function buildPresetSkeleton(kind, { cx = 0, cy = 0, width = presetDefaultSize(kind).width, height = presetDefaultSize(kind).height } = {}) {
  const left = cx - width / 2;
  const top = cy - height / 2;
  switch (kind) {
    case "triangle":
      return [lineBase(left, top + height, presetPoints("triangle", width, height), rigid("triangle"))];
    case "hexagon":
      return [lineBase(left, top, presetPoints("hexagon", width, height), rigid("hexagon"))];
    case "funnel":
      return [lineBase(left, top, presetPoints("funnel", width, height), rigid("funnel"))];
    case "cylinder": {
      const ry = cylinderCapRadius(height);
      return [
        { ...lidBase, x: left, y: top, width, height: ry * 2 },
        lineBase(left, top + ry, presetPoints("cylinder-body", width, height), rigid("cylinder-body")),
      ];
    }
    case "cloud":
    case "document":
    case "speech-bubble": {
      const points = presetPoints(kind, width, height);
      const [x, y] = points[0];
      return [lineBase(left + x, top + y, points.map(([px, py]) => [px - x, py - y]), rigid(kind))];
    }
    case "queue": {
      const rx = cylinderCapRadius(width);
      const points = presetPoints("queue-body", width, height);
      return [
        { ...lidBase, x: left + width - rx * 2, y: top, width: rx * 2, height },
        lineBase(left + width - rx, top, points.map(([px, py]) => [px - points[0][0], py]), rigid("queue-body")),
      ];
    }
    case "person": {
      const head = { width: Math.min(width, height * 0.5), height: height * 0.5 };
      const body = presetPoints("person-body", width, height * 0.44);
      return [
        { ...lidBase, x: left + (width - head.width) / 2, y: top, ...head },
        lineBase(left + body[0][0], top + height - height * 0.44 + body[0][1], body.map(([px, py]) => [px - body[0][0], py - body[0][1]]), rigid("person-body")),
      ];
    }
    case "sticky-note":
      return [{
        // Excalidraw's own note: its text wraps and shrinks to fit, and the paper grows when that is not enough.
        type: "stickynote", x: left, y: top, width, height,
        strokeColor: INK, backgroundColor: NOTE_COLORS[0][0], strokeWidth: 1, roughness: 0, opacity: 100,
        roundness: { type: 3 },
        customData: { isNote: true },
      }];
    default:
      return [];
  }
}

export const PRESET_KINDS = Object.freeze(["triangle", "hexagon", "funnel", "cylinder", "cloud", "person", "queue", "document", "speech-bubble", "sticky-note"]);

/* ------------------------------------------------------------------ the armed tool */

// An armed preset is Excalidraw's own "custom" tool, so choosing any other tool, V or Escape disarms it like any tool.
const TOOL_PREFIX = "sketchizi-shape-";
/** Style family of the outline shapes: they share the options and the remembered look of the Rectangle tool. */
export const PRESET_SHAPE_TYPE = "preset-shape";
export const presetToolId = (kind) => `${TOOL_PREFIX}${kind}`;

/** Preset kind of a tool id ("sketchizi-shape-hexagon") or of an Excalidraw `activeTool`, or null. */
export function presetKindOfTool(tool) {
  const id = String((typeof tool === "string" ? tool : tool?.type === "custom" && tool.customType) || "").toLowerCase();
  const kind = id.startsWith(TOOL_PREFIX) ? id.slice(TOOL_PREFIX.length) : null;
  return PRESET_KINDS.includes(kind) ? kind : null;
}

/** Tool id for the dock: the id of an armed preset or stamp, otherwise Excalidraw's tool type. */
export const dockToolIdOf = (activeTool) => (presetKindOfTool(activeTool) || stampKindOfTool(activeTool) ? activeTool.customType : activeTool?.type || "selection");

/** Tool type for style options and remembered styles. A sticky note brings its own colors, so it has none. */
export function styleToolTypeOf(activeTool) {
  const kind = presetKindOfTool(activeTool);
  if (kind) return kind === "sticky-note" ? "custom" : PRESET_SHAPE_TYPE;
  return activeTool?.type || "selection";
}

/* ------------------------------------------------------------------ finished shapes are not bendable */

const RIGID_KINDS = Object.freeze(["triangle", "hexagon", "funnel", "cylinder-body", "cloud", "person-body", "queue-body", "document", "speech-bubble", "star"]);
const SHAPE_TOLERANCE = 0.004;

/** Points scaled into a 1 x 1 box, or null for a flat line. */
function unitPoints(points) {
  const xs = points.map((point) => Number(point?.[0]) || 0);
  const ys = points.map((point) => Number(point?.[1]) || 0);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - left, Math.max(...ys) - top];
  if (!(width > 0 && height > 0)) return null;
  return points.map((_, index) => [(xs[index] - left) / width, (ys[index] - top) / height]);
}

// Shapes drawn before the marker existed are recognised by their exact outline, at any size and also flipped.
const LEGACY_OUTLINES = ["triangle", "hexagon", "funnel"].map((kind) => [kind, unitPoints(presetPoints(kind, 1, 1))]);
function legacyKind(points) {
  if (!Array.isArray(points) || ![4, 7].includes(points.length)) return null;
  const unit = unitPoints(points);
  if (!unit) return null;
  const same = (outline, flipX, flipY) => outline.length === unit.length && outline.every(([x, y], index) =>
    Math.abs((flipX ? 1 - x : x) - unit[index][0]) < SHAPE_TOLERANCE && Math.abs((flipY ? 1 - y : y) - unit[index][1]) < SHAPE_TOLERANCE);
  const match = LEGACY_OUTLINES.find(([, outline]) => [[false, false], [true, false], [false, true], [true, true]].some(([x, y]) => same(outline, x, y)));
  return match ? match[0] : null;
}

/** Which finished shape a line element outlines ("triangle", "hexagon", ...), or null for a real line. */
export function rigidShapeKind(element) {
  if (element?.type !== "line") return null;
  const marked = element.customData?.presetShape;
  return RIGID_KINDS.includes(marked) ? marked : legacyKind(element.points);
}

/** Style type of an element: the outline shapes count as shapes, not as lines. */
export const styleElementType = (element) => (rigidShapeKind(element) ? PRESET_SHAPE_TYPE : element?.type);

/* ------------------------------------------------------------------ drag geometry */

/** Box spanned by a drag in scene coordinates. Shift keeps it square, Alt grows it from the starting point. */
export function presetDragBox(start, end, { square = false, fromCenter = false } = {}) {
  let dx = end.x - start.x;
  let dy = end.y - start.y;
  if (square) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -size : size;
    dy = dy < 0 ? -size : size;
  }
  const from = fromCenter ? { x: start.x - dx, y: start.y - dy } : start;
  const to = { x: start.x + dx, y: start.y + dy };
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) };
}

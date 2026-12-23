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

export const PRESET_DEFAULT_SIZE = Object.freeze({ width: 160, height: 140 });

const NOTE_SIZE = Object.freeze({ width: 180, height: 140 });
export const presetDefaultSize = (kind) => (kind === "sticky-note" ? NOTE_SIZE : PRESET_DEFAULT_SIZE);

const INK = "#1e1e1e";
const NOTE_FILL = "#fff3a3";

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

const DRUM_ARC_STEPS = 16;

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
    default:
      return null;
  }
}

export const cylinderCapRadius = (h) => Math.min(h / 2, Math.max(8, Math.round(h * 0.14)));

/**
 * Skeletons for one preset centred on (cx, cy). `groupId` is required for the
 * two-element cylinder and is attached by the inserter after conversion.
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
        {
          type: "ellipse", x: left, y: top, width, height: ry * 2,
          strokeColor: INK, backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, roughness: 1, opacity: 100,
        },
        lineBase(left, top + ry, presetPoints("cylinder-body", width, height), rigid("cylinder-body")),
      ];
    }
    case "sticky-note":
      return [{
        type: "rectangle", x: left, y: top, width, height,
        strokeColor: "#b08900", backgroundColor: NOTE_FILL, fillStyle: "solid", strokeWidth: 1, roughness: 0, opacity: 100,
        roundness: { type: 3 },
        customData: { isNote: true },
        label: { text: "Note", fontSize: 20, strokeColor: INK },
      }];
    default:
      return [];
  }
}

export const PRESET_KINDS = Object.freeze(["triangle", "hexagon", "funnel", "cylinder", "sticky-note"]);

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

/** Tool id for the dock: the preset's id while one is armed, otherwise Excalidraw's tool type. */
export const dockToolIdOf = (activeTool) => (presetKindOfTool(activeTool) ? activeTool.customType : activeTool?.type || "selection");

/** Tool type for style options and remembered styles. A sticky note brings its own colors, so it has none. */
export function styleToolTypeOf(activeTool) {
  const kind = presetKindOfTool(activeTool);
  if (kind) return kind === "sticky-note" ? "custom" : PRESET_SHAPE_TYPE;
  return activeTool?.type || "selection";
}

/* ------------------------------------------------------------------ finished shapes are not bendable */

const RIGID_KINDS = Object.freeze(["triangle", "hexagon", "funnel", "cylinder-body"]);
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

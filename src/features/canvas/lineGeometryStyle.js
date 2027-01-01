/** Path styles of lines and arrows (straight, curved, elbow, rounded elbow), shared by the options bar and the tool dock. */
import { absolutePointsToPatch, getAbsolutePoints, getRoutingMode, getRoutingPatch, normalizeOrthogonalPath } from "./arrowRouting.js";
import { readConnectorBindings } from "./connectorBinding.js";

const LINE_GEOMETRIES = ["straight", "curved", "elbow", "rounded-elbow"];

/** Direction in which an attached end leaves its shape: [1, 0] on the right side, [0, -1] on top ... null when unattached. */
function sideOf(binding) {
  if (binding?.side === null) return null; // on a line or in a picture there is none
  const [x, y] = Array.isArray(binding?.fixedPoint) ? binding.fixedPoint : [binding?.normalizedOffset?.x, binding?.normalizedOffset?.y];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const sides = [[x, [-1, 0]], [1 - x, [1, 0]], [y, [0, -1]], [1 - y, [0, 1]]];
  return sides.reduce((nearest, side) => (side[0] < nearest[0] ? side : nearest))[1];
}

/**
 * Elbow path of an arrow between two shapes that leaves and enters them head-on, instead of running along an edge.
 * Null when the ends are not attached or point away from each other; the plain elbow is used then.
 */
function cornersBetweenShapes(element, [a, b]) {
  const bound = readConnectorBindings(element);
  const from = sideOf(element.startBinding || bound.start);
  const to = sideOf(element.endBinding || bound.end);
  if (!from || !to) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx * from[0] + dy * from[1] <= 0 || dx * to[0] + dy * to[1] >= 0) return null;
  if (from[0] && to[0]) return [a, { x: a.x + dx / 2, y: a.y }, { x: a.x + dx / 2, y: b.y }, b];
  if (from[1] && to[1]) return [a, { x: a.x, y: a.y + dy / 2 }, { x: b.x, y: a.y + dy / 2 }, b];
  return [a, from[0] ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b];
}

// Multi-point lines / arrows keep every waypoint when the routing style changes;
// only 2-point elements use the compact start/end reshaping below.
function applyWaypointGeometryStyle(element, style) {
  const absolute = getAbsolutePoints(element);
  let patch;
  if (style === "curved") patch = getRoutingPatch(element, "curve");
  else if (style === "elbow" && element.type === "arrow") {
    const corners = absolute.length === 2 ? cornersBetweenShapes(element, absolute) : null;
    patch = { ...getRoutingPatch(element, "elbow"), ...(corners ? absolutePointsToPatch(corners) : {}) };
  }
  else if (style === "elbow" || style === "rounded-elbow") {
    patch = {
      ...absolutePointsToPatch(normalizeOrthogonalPath(absolute)),
      ...(element.type === "arrow" ? { elbowed: false } : {}),
      roundness: style === "rounded-elbow" ? { type: 2 } : null,
    };
  } else patch = getRoutingPatch(element, "polyline");
  return {
    ...element,
    ...patch,
    customData: { ...(element.customData || {}), sketchiziLineGeometry: style },
    version: (Number(element.version) || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    updated: Date.now(),
  };
}

/**
 * An elbow's corners and the single bend of a curve belong to that style, not to the user. Leaving the style drops them,
 * otherwise "Straight" would keep the old corners and still look like an elbow.
 */
function withoutGeneratedBends(element, style) {
  const points = element.points;
  if (!Array.isArray(points) || points.length < 3) return element;
  const from = getLineGeometryStyle(element);
  const generated = from === "elbow" || from === "rounded-elbow" || (from === "curved" && points.length === 3);
  if (!generated || from === style) return element;
  return { ...element, points: [points[0], points[points.length - 1]] };
}

export function applyLineGeometryStyle(source, style) {
  if (!source || !["line", "arrow"].includes(source.type)) return source;
  const element = withoutGeneratedBends(source, style);
  // Arrow "Elbow" is Excalidraw's native orthogonal routing (elbowed: true), also
  // for a fresh 2-point arrow, so it stays elbowed and re-routes when bound.
  if (element.type === "arrow" && style === "elbow") return applyWaypointGeometryStyle(element, style);
  if (Array.isArray(element.points) && element.points.length > 2) return applyWaypointGeometryStyle(element, style);
  const points = Array.isArray(element.points) && element.points.length >= 2
    ? element.points
    : [[0, 0], [Number(element.width) || 0, Number(element.height) || 0]];
  const start = points[0];
  const end = points[points.length - 1];
  let nextPoints = [start, end];
  let roundness = null;

  if (style === "curved") {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const length = Math.hypot(dx, dy) || 1;
    // Bend scales with endpoint distance but stays bounded for very long arrows.
    const offset = Math.min(120, Math.max(24, length * 0.22));
    nextPoints = [start, [
      (start[0] + end[0]) / 2 - (dy / length) * offset,
      (start[1] + end[1]) / 2 + (dx / length) * offset,
    ], end];
    roundness = { type: 2 };
  } else if (style === "elbow" || style === "rounded-elbow") {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    nextPoints = [start, Math.abs(dx) >= Math.abs(dy) ? [end[0], start[1]] : [start[0], end[1]], end];
    if (style === "rounded-elbow") roundness = { type: 2 };
  }

  const compactPoints = nextPoints.filter((point, index) =>
    index === 0 || point[0] !== nextPoints[index - 1][0] || point[1] !== nextPoints[index - 1][1],
  );
  return {
    ...element,
    points: compactPoints,
    roundness,
    elbowed: element.type === "arrow" ? false : element.elbowed,
    customData: { ...(element.customData || {}), sketchiziLineGeometry: style },
    width: Math.max(Number(element.width) || 0, ...compactPoints.map((point) => Math.abs(point[0]))),
    height: Math.max(Number(element.height) || 0, ...compactPoints.map((point) => Math.abs(point[1]))),
    version: (Number(element.version) || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    updated: Date.now(),
  };
}

export function getLineGeometryStyle(element) {
  const saved = element?.customData?.sketchiziLineGeometry;
  if (LINE_GEOMETRIES.includes(saved)) return saved;
  const mode = getRoutingMode(element);
  if (mode === "elbow") return "elbow";
  if (mode === "curve") return element?.points?.length > 2 ? "curved" : "straight";
  return "straight";
}

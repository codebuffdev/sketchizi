// Lines and arrows as something to point at: a place on one is how far along it, from 0 to 1. Plain data, no Excalidraw imports.
import { rigidShapeKind } from "./presetShapes.js";

const CURVE_STEPS = 12;

/** A line or arrow that is not the outline of a finished shape. */
export const isPathTarget = (element) => (element?.type === "line" || element?.type === "arrow") && !element.isDeleted
  && Array.isArray(element.points) && element.points.length > 1 && !rigidShapeKind(element);

/** A curve as it is drawn: each bend is passed in the direction from the point before it to the one after it. */
function smooth(points) {
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    for (let step = 1; step <= CURVE_STEPS; step += 1) {
      const t = step / CURVE_STEPS, s = 1 - t;
      out.push([0, 1].map((k) => s ** 3 * p1[k] + 3 * s * s * t * c1[k] + 3 * s * t * t * c2[k] + t ** 3 * p2[k]));
    }
  }
  return out;
}

/** The way a line runs on the canvas, as short straight pieces. */
export function pathPoints(element) {
  const local = element.roundness && !element.elbowed && element.points.length > 2 ? smooth(element.points) : element.points;
  const angle = Number(element.angle) || 0;
  if (!angle) return local.map(([x, y]) => ({ x: element.x + x, y: element.y + y }));
  const xs = local.map((p) => p[0]), ys = local.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return local.map(([x, y]) => ({ x: element.x + cx + (x - cx) * cos - (y - cy) * sin, y: element.y + cy + (x - cx) * sin + (y - cy) * cos }));
}

const lengthsOf = (way) => way.slice(1).map((p, i) => Math.hypot(p.x - way[i].x, p.y - way[i].y));

/** The point `share` (0 to 1) of the way along. */
export function pointOnPath(element, share) {
  const way = pathPoints(element), lengths = lengthsOf(way);
  let left = Math.min(1, Math.max(0, share)) * lengths.reduce((sum, length) => sum + length, 0);
  for (let i = 0; i < lengths.length; i += 1) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      return { x: way[i].x + (way[i + 1].x - way[i].x) * t, y: way[i].y + (way[i + 1].y - way[i].y) * t };
    }
    left -= lengths[i];
  }
  return { ...way[way.length - 1] };
}

/** The nearest place on a line: { share, x, y, distance, dx, dy, segment } with the direction of the line there and between which of its points, or null beyond `reach`. */
export function nearestOnPath(element, point, reach = Infinity) {
  if (!Number(element.angle) && Number.isFinite(reach)) {
    // Most lines are nowhere near; a curve swings out of its points by less than their own extent.
    const xs = element.points.map((p) => p[0]), ys = element.points.map((p) => p[1]);
    const swing = element.roundness ? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 3 : 0, pad = reach + swing;
    const x = point.x - element.x, y = point.y - element.y;
    if (x < Math.min(...xs) - pad || x > Math.max(...xs) + pad || y < Math.min(...ys) - pad || y > Math.max(...ys) + pad) return null;
  }
  const way = pathPoints(element), lengths = lengthsOf(way), total = lengths.reduce((sum, length) => sum + length, 0);
  if (!(total > 1)) return null;
  let best = null, before = 0;
  lengths.forEach((length, i) => {
    if (length > 0) {
      const a = way[i], dx = (way[i + 1].x - a.x) / length, dy = (way[i + 1].y - a.y) / length;
      const along = Math.min(length, Math.max(0, (point.x - a.x) * dx + (point.y - a.y) * dy));
      const x = a.x + dx * along, y = a.y + dy * along, distance = Math.hypot(point.x - x, point.y - y);
      if (distance <= reach && (!best || distance < best.distance)) best = { share: (before + along) / total, x, y, distance, dx, dy, segment: way.length > element.points.length ? Math.floor(i / CURVE_STEPS) : i };
    }
    before += length;
  });
  return best && { ...best, total };
}

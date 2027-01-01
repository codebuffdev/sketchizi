import { normalizeBounds } from "./connectorBinding.js";
import { nearestOnPath } from "./pathTarget.js";

const LINE_LEFT = 38;  // px of line that must stay in view along with the words
const GAP = 8;
const FARTHEST = 130;  // px: beside a very large shape the words stay with the line

/** Pure: where words of this size go (top left corner), given where the editor puts them: on the line. */
export function labelSpot(arrow, { width, height }, at, shapes = []) {
  const center = { x: at.x + width / 2, y: at.y + height / 2 };
  const line = nearestOnPath(arrow, center);
  if (!line) return at;
  const across = Math.abs(line.dx), up = Math.abs(line.dy), along = width * across + height * up;
  if (along + LINE_LEFT <= line.total) return at;
  const covers = along + GAP > line.total; // they would run over the shapes as well
  const boxes = covers ? shapes.map(normalizeBounds).filter(Boolean) : [];
  if (across >= up) {
    const edge = center.y - (up / across) * Math.min(width, line.total * across) / 2 - GAP;
    const over = boxes.filter((box) => box.minX < at.x + width && box.maxX > at.x && box.maxY > edge - height && center.y - box.minY <= FARTHEST);
    return { x: at.x, y: Math.min(edge, ...over.map((box) => box.minY - GAP)) - height };
  }
  const edge = center.x + (across / up) * Math.min(height, line.total * up) / 2 + GAP;
  const beside = boxes.filter((box) => box.minY < at.y + height && box.maxY > at.y && box.minX < edge + width && box.maxX - center.x <= FARTHEST);
  return { x: Math.max(edge, ...beside.map((box) => box.maxX + GAP)), y: at.y };
}

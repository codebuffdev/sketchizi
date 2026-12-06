/**
 * Alignment snapping for spatial text elements. Pure and render-free: it returns the correction to apply
 * and the guide segments to draw; AlignmentGuides.jsx owns drawing and the scene write.
 *
 * The 6px threshold is a SCREEN distance, so the scene-space tolerance is 6 / zoom. A fixed scene tolerance
 * would feel loose when zoomed out and impossible to hit when zoomed in.
 */
import { SNAP_THRESHOLD_PX } from "./spatialTextModel.js";

export const snapThresholdScene = (zoom, px = SNAP_THRESHOLD_PX) => px / Math.max(0.0001, Number(zoom) || 1);

const edges = (box) => ({
  x: [box.x, box.x + box.width / 2, box.x + box.width],
  y: [box.y, box.y + box.height / 2, box.y + box.height],
});

export const boxOf = (element) => ({
  x: Number(element.x) || 0,
  y: Number(element.y) || 0,
  width: Math.abs(Number(element.width) || 0),
  height: Math.abs(Number(element.height) || 0),
  id: element.id,
});

/**
 * Candidate snap targets: live, non-moving elements that intersect the (padded) visible scene rectangle.
 * Filtering to the viewport keeps a canvas with thousands of elements cheap: only what the user can see can
 * be a visible guide.
 */
export function collectSnapTargets(elements, movingIds, visibleScene = null, pad = 200) {
  const out = [];
  for (const element of elements || []) {
    if (!element || element.isDeleted || element.deleted || movingIds.has(element.id)) continue;
    if (element.type === "arrow" || element.type === "line" || element.type === "freedraw") continue;
    if (element.containerId) continue; // text bound to a shape is positioned by its shape
    const box = boxOf(element);
    if (visibleScene) {
      if (box.x + box.width < visibleScene.x - pad || box.x > visibleScene.x + visibleScene.width + pad) continue;
      if (box.y + box.height < visibleScene.y - pad || box.y > visibleScene.y + visibleScene.height + pad) continue;
    }
    out.push(box);
  }
  return out;
}

/** The scene rectangle currently visible in the viewport. */
export function visibleSceneRect(appState = {}, width = 0, height = 0) {
  const zoom = Math.max(0.0001, Number(appState.zoom?.value ?? appState.zoom) || 1);
  return { x: -(Number(appState.scrollX) || 0), y: -(Number(appState.scrollY) || 0), width: width / zoom, height: height / zoom };
}

function bestAxis(movingValues, targetBoxes, axis, threshold) {
  let best = null;
  for (const target of targetBoxes) {
    const tv = edges(target)[axis];
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        const delta = tv[j] - movingValues[i];
        const distance = Math.abs(delta);
        if (distance > threshold) continue;
        if (!best || distance < best.distance - 1e-9) best = { delta, distance, position: tv[j], kind: ["edge", "center", "edge"][j] };
      }
    }
  }
  return best;
}

/**
 * Snap `moving` (a {x,y,width,height} box in scene units) to the closest edge / centre axis of `targets`.
 * Returns { dx, dy, guides } where guides are the final aligned lines:
 *   { axis: "x"|"y", position, start, end, kind }   ("x" = vertical line at x=position)
 * Hold Alt (pass `disabled`) to suppress snapping.
 */
export function computeAlignmentSnap(moving, targets, { zoom = 1, thresholdPx = SNAP_THRESHOLD_PX, disabled = false } = {}) {
  if (disabled || !moving || !targets?.length) return { dx: 0, dy: 0, guides: [] };
  const threshold = snapThresholdScene(zoom, thresholdPx);
  const m = edges(moving);
  const bx = bestAxis(m.x, targets, "x", threshold);
  const by = bestAxis(m.y, targets, "y", threshold);
  const dx = bx ? bx.delta : 0;
  const dy = by ? by.delta : 0;

  // Guides are computed against the SNAPPED box so they sit exactly on the aligned lines.
  const snapped = { x: moving.x + dx, y: moving.y + dy, width: moving.width, height: moving.height };
  const s = edges(snapped);
  const guides = [];
  const EPS = 0.5 / Math.max(0.0001, Number(zoom) || 1);
  const addGuides = (axis, values, crossStart, crossEnd, matchOn) => {
    const seen = new Set();
    for (const target of targets) {
      const tv = edges(target)[axis];
      const tc = axis === "x" ? [target.y, target.y + target.height] : [target.x, target.x + target.width];
      for (let i = 0; i < 3; i += 1) {
        for (let j = 0; j < 3; j += 1) {
          if (!matchOn || Math.abs(tv[j] - values[i]) > EPS) continue;
          const key = `${axis}:${Math.round(tv[j] * 100)}`;
          const start = Math.min(crossStart, tc[0]);
          const end = Math.max(crossEnd, tc[1]);
          const existing = guides.find((g) => g.key === key);
          if (existing) { existing.start = Math.min(existing.start, start); existing.end = Math.max(existing.end, end); continue; }
          if (seen.has(key)) continue;
          seen.add(key);
          guides.push({ key, axis, position: tv[j], start, end, kind: j === 1 ? "center" : "edge" });
        }
      }
    }
  };
  addGuides("x", s.x, snapped.y, snapped.y + snapped.height, Boolean(bx));
  addGuides("y", s.y, snapped.x, snapped.x + snapped.width, Boolean(by));
  return { dx, dy, guides: guides.map(({ key, ...rest }) => rest) };
}

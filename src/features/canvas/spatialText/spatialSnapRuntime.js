/**
 * Glue between the selection and the snap engine: decide whether the current drag should snap, and to what.
 * Pure (no React, no Excalidraw), so the interaction rules are unit-tested.
 *
 * Snapping applies when EVERY selected element is a spatial text variant (free text, Markdown, Sticky, Code).
 * Mixed selections keep the existing alignment-guide behaviour untouched.
 */
import { getSpatialVariant } from "./spatialTextModel.js";
import { collectSnapTargets, computeAlignmentSnap, visibleSceneRect } from "./alignmentSnap.js";

/** Union bounding box (scene units) of the given elements. */
export function unionBox(elements) {
  let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
  for (const el of elements) {
    const x = Number(el.x) || 0; const y = Number(el.y) || 0;
    const w = Math.abs(Number(el.width) || 0); const h = Math.abs(Number(el.height) || 0);
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + w); bottom = Math.max(bottom, y + h);
  }
  if (!Number.isFinite(left)) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * @returns {null | { dx, dy, ids: string[], guides }}  null when snapping does not apply to this selection.
 */
export function computeSpatialSnapForSelection(elements, selectedIds, appState, viewport, { disabled = false } = {}) {
  if (!selectedIds || !selectedIds.size) return null;
  const moving = (elements || []).filter((el) => selectedIds.has(el.id) && !el.isDeleted);
  if (!moving.length || moving.length !== selectedIds.size) return null;
  if (!moving.every((el) => getSpatialVariant(el))) return null;
  const box = unionBox(moving);
  if (!box) return null;
  const zoom = Math.max(0.0001, Number(appState?.zoom?.value ?? appState?.zoom) || 1);
  const targets = collectSnapTargets(elements, selectedIds, visibleSceneRect(appState, viewport?.width || 0, viewport?.height || 0));
  const result = computeAlignmentSnap(box, targets, { zoom, disabled });
  return { dx: result.dx, dy: result.dy, ids: moving.map((el) => el.id), guides: result.guides };
}

/** Guides in the shape AlignmentGuides.jsx renders (kind "snap" = crisp 1px emerald line). */
export const toDisplayGuides = (guides) => guides.map((g) => ({ axis: g.axis, position: g.position, start: g.start - 8, end: g.end + 8, kind: "snap", distance: 0 }));

/** Apply a snap delta to the listed elements, bumping versions so Excalidraw and collaboration see the change. */
export function applySnapDelta(elements, { dx, dy, ids }, now = Date.now()) {
  if (!dx && !dy) return elements;
  const set = new Set(ids);
  return elements.map((el) => (set.has(el.id)
    ? { ...el, x: el.x + dx, y: el.y + dy, version: (Number(el.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: now }
    : el));
}

// A box that is drawn already becomes a circle or a diamond, and back. It stays the same element: its words, its arrows, its
// colours and its place in the order come along.
import { FIT_SHAPE_TYPES, isFitted, planContainerExpansion } from "./containerAutoExpand/containerFit.js";

export const SHAPE_KINDS = Object.freeze([["rectangle", "Box"], ["rounded-rectangle", "Rounded box"], ["ellipse", "Ellipse"], ["diamond", "Diamond"]]);

/** Which of the kinds this is, or null for anything else (notes, outlines of several points, arrows). */
export const shapeKindOf = (element) => (!element || !FIT_SHAPE_TYPES.has(element.type) || !isFitted(element) ? null
  : element.type === "rectangle" && element.roundness ? "rounded-rectangle" : element.type);

/** The elements with the chosen ones turned into `kind`, or null when that changes nothing. The words inside get the room they need. */
export function changeShapes(elements, ids, kind, { measure, wrap, now = Date.now() }) {
  const changed = new Set();
  const next = elements.map((element) => {
    const from = ids.has(element.id) && !element.isDeleted ? shapeKindOf(element) : null;
    if (!from || from === kind) return element;
    changed.add(element.id);
    const round = kind === "rounded-rectangle" ? { type: 3 } : kind === "diamond" && element.roundness ? { type: 2 } : null;
    return { ...element, type: kind === "rounded-rectangle" ? "rectangle" : kind, roundness: round, version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now };
  });
  if (!changed.size) return null;
  const patches = planContainerExpansion({ elements: next, containerIds: changed, measure, wrap });
  return next.map((element) => (patches.has(element.id) ? { ...element, ...patches.get(element.id) } : element));
}

import { orderByFractionalIndex, syncInvalidIndices } from "@excalidraw/element";

/**
 * Two people who add something at the same moment both get the same place in the stacking order. Everyone settles that
 * the same way (by index, then by id) and keeps it to themselves: Excalidraw would count it as an edit, and that copy,
 * with its higher version, could win over what the other person is still drawing.
 */
const placed = new Map(); // id -> { version, shared, own }: the place everyone was given, and the one used here instead

const versionsOf = (elements) => new Map(elements.map((element) => [element, [element.version, element.versionNonce, element.updated, element.index]]));
const putBack = (versions) => {
  for (const [element, [version, versionNonce, updated, index]] of versions) {
    if (element.version === version) continue;
    Object.assign(element, { version, versionNonce, updated });
    placed.set(element.id, { version, shared: index, own: element.index });
  }
};
/** Back to the shared places, so that the outcome does not depend on what arrived first. An edited element keeps its own. */
const toSharedPlaces = (elements) => {
  for (const element of elements) {
    const place = placed.get(element.id);
    if (!place) continue;
    if (place.version === element.version && place.own === element.index) element.index = place.shared;
    else if (element.version > place.version) placed.delete(element.id);
  }
};

/** Elements as they came in, as copies in their stacking order. */
export function inRoomOrder(elements) {
  const ordered = orderByFractionalIndex((elements || []).map((element) => ({ ...element })));
  const versions = versionsOf(ordered);
  syncInvalidIndices(ordered);
  putBack(versions);
  return ordered;
}

/** Runs `merge` (Excalidraw's reconcileElements) without letting it count a settled place as an edit. */
export function mergeInRoomOrder(local, remote, merge) {
  toSharedPlaces(local);
  toSharedPlaces(remote);
  const versions = versionsOf([...local, ...remote]);
  const merged = merge(local, remote);
  putBack(versions);
  return merged;
}

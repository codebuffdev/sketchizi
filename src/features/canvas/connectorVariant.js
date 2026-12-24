/** Change arrows / lines that are already drawn to another type of the dock's Arrow or Line menu. */
import { applyLineGeometryStyle, getLineGeometryStyle } from "./lineGeometryStyle.js";
import { rigidShapeKind } from "./presetShapes.js";

/** "arrow" | "line" when everything selected is an unlocked connector of that one type, else null. */
export function selectedConnectors(elements, appState) {
  const picked = (elements || []).filter((element) => appState?.selectedElementIds?.[element.id] && !element.isDeleted);
  const type = picked[0]?.type;
  if (type !== "arrow" && type !== "line") return null;
  // Triangles, funnels, stars ... are closed lines, not connectors.
  if (picked.some((element) => element.type !== type || element.locked || element.polygon || rigidShapeKind(element))) return null;
  return { type, ids: picked.map((element) => element.id) };
}

/** The element drawn as `patch` (a dock variant's lineGeometry, heads and stroke style). Colour, width and ends stay. */
export function applyConnectorVariant(element, patch) {
  const { lineGeometry, ...style } = patch;
  // An elbow or curve that keeps its path keeps the bends the user made.
  const keepPath = lineGeometry !== "straight" && getLineGeometryStyle(element) === lineGeometry;
  const routed = keepPath ? element : applyLineGeometryStyle(element, lineGeometry);
  return {
    ...routed,
    ...style,
    version: (Number(element.version) || 0) + 1,
    versionNonce: Math.floor(Math.random() * 2147483647),
    updated: Date.now(),
  };
}

// Excalidraw draws a freedraw stroke several times thicker than its stored strokeWidth (perfect-freehand outline), so
// the dock's pixel value cannot be stored as is. One factor for every width keeps the steps even; it is chosen so that
// the default 2px pen keeps the exact stored width (0.612) and look it always had.
const STORED_PER_PX = 0.306;
const PX_BY_KEY = { thin: 1, medium: 2, bold: 4, extraBold: 8 };

/** Dock pixels -> strokeWidth stored on a freedraw element. */
export function freeDrawStoredWidth(px) {
  const width = Number(px);
  return (Number.isFinite(width) && width > 0 ? width : 2) * STORED_PER_PX;
}

/** strokeWidth stored on a freedraw element -> whole dock pixels (older strokes show the nearest one). */
export function freeDrawDisplayWidth(stored) {
  const width = Number(stored);
  return Number.isFinite(width) && width > 0 ? Math.max(1, Math.round(width / STORED_PER_PX)) : 2;
}

/** Stored width for the next pen stroke. The number is exact; the key only knows Excalidraw's own three steps. */
export function getFreeDrawElementWidth(appState = {}) {
  const px = Number(appState?.currentItemStrokeWidth);
  return freeDrawStoredWidth(px > 0 ? px : PX_BY_KEY[appState?.currentItemStrokeWidthKey]);
}

const VALID_STROKE_WIDTH_KEYS = new Set(["thin", "medium", "bold"]);
const LEGACY_WIDTH_TO_KEY = new Map([[1, "thin"], [2, "medium"], [4, "bold"]]);

/** Resolve current and legacy appState width formats used by Sketchizi's dock. */
export function getFreeDrawStrokeWidthKey(appState = {}) {
  // Sketchizi's dock writes the legacy numeric field. Prefer it when present,
  // otherwise use the current Excalidraw width key.
  const legacyKey = LEGACY_WIDTH_TO_KEY.get(Number(appState?.currentItemStrokeWidth));
  if (legacyKey) return legacyKey;
  const key = appState?.currentItemStrokeWidthKey;
  return VALID_STROKE_WIDTH_KEYS.has(key) ? key : "medium";
}

/**
 * Freeform Text width behaviour.
 *
 * Excalidraw already provides the interactive part natively: dragging a side handle sets a fixed wrapping width
 * (autoResize: false, font size unchanged, text reflows) and dragging a corner handle scales font size and box
 * together. What it lacks is "double-click a side handle to return to natural width", implemented here.
 */
export const SIDE_HANDLE_HIT_PX = 10;

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/** Free-standing (not shape-bound) text, the only element this applies to. */
export const isFreeformText = (el) => Boolean(el && el.type === "text" && !el.containerId && !el.isDeleted);

/** "fixed-width" when the user pinned a wrapping width, "auto-width" otherwise (matches the spec's sizingMode). */
export const sizingModeOf = (el) => (el && el.autoResize === false ? "fixed-width" : "auto-width");

/**
 * Which vertical side handle (if any) a scene-space point is on. Handles sit mid-height on the left/right edges;
 * the hit radius is in SCREEN px so it feels the same at any zoom. Angle-rotated text is ignored.
 */
export function hitSideHandle(el, point, zoom = 1, hitPx = SIDE_HANDLE_HIT_PX) {
  if (!isFreeformText(el) || num(el.angle) !== 0) return null;
  const z = Math.max(0.0001, num(zoom, 1));
  const r = hitPx / z;
  const x = num(el.x); const y = num(el.y); const w = Math.abs(num(el.width)); const h = Math.abs(num(el.height));
  const midY = y + h / 2;
  const dy = Math.abs(point.y - midY);
  // Handles are small circles; allow the full lower/upper quarter so tall text is still easy to hit.
  if (dy > Math.max(r, h / 4)) return null;
  if (Math.abs(point.x - x) <= r) return "left";
  if (Math.abs(point.x - (x + w)) <= r) return "right";
  return null;
}

/**
 * Patch that returns a fixed-width text to its natural width: unwrapped text, autoResize true, width = widest line.
 * `measure({ text, fontSize, fontFamily, lineHeight })` -> { width, height } (browser canvas in the app, fake in tests).
 * A right-anchored side keeps its right edge fixed so the text does not appear to jump.
 */
export function naturalWidthPatch(el, side, measure) {
  const source = String(el.originalText ?? el.text ?? "");
  const lineHeight = num(el.lineHeight, 1.25);
  const { width, height } = measure({ text: source, fontSize: num(el.fontSize, 20), fontFamily: el.fontFamily, lineHeight });
  const w = Math.max(1, Math.ceil(width));
  let x = num(el.x);
  if (side === "right" || el.textAlign === "right") x = num(el.x) + Math.abs(num(el.width)) - w;
  else if (el.textAlign === "center" && side !== "left") x = num(el.x) + (Math.abs(num(el.width)) - w) / 2;
  return { autoResize: true, text: source, originalText: source, width: w, height: Math.max(1, height), x };
}

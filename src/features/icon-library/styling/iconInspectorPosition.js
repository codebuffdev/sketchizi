// Pure placement maths for the floating Icon Appearance inspector.
// Rect = { left, top, width, height } in viewport (client) pixels.

const num = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);

/** Scene point -> viewport point, the same formula as Excalidraw's sceneCoordsToViewportCoords. */
export function sceneToViewport(x, y, appState = {}) {
  const zoom = num(appState.zoom?.value, 1) || 1;
  return [(x + num(appState.scrollX)) * zoom + num(appState.offsetLeft), (y + num(appState.scrollY)) * zoom + num(appState.offsetTop)];
}

/** Viewport rect that encloses the given (possibly rotated) scene elements, or null. */
export function iconScreenRect(elements = [], appState = {}) {
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const element of elements) {
    if (!element || !Number.isFinite(element.x) || !Number.isFinite(element.y)) continue;
    const w = num(element.width); const h = num(element.height);
    const cx = element.x + w / 2; const cy = element.y + h / 2;
    const angle = num(element.angle);
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    for (const [px, py] of [[element.x, element.y], [element.x + w, element.y], [element.x, element.y + h], [element.x + w, element.y + h]]) {
      const dx = px - cx; const dy = py - cy;
      const [vx, vy] = sceneToViewport(cx + dx * cos - dy * sin, cy + dx * sin + dy * cos, appState);
      minX = Math.min(minX, vx); minY = Math.min(minY, vy); maxX = Math.max(maxX, vx); maxY = Math.max(maxY, vy);
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY };
}

export function overlapArea(a, b) {
  if (!a || !b) return 0;
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Chooses where the inspector goes: beside the icon (right, left), then below, then above.
 * Every candidate is clamped into the viewport; the first candidate that clears the icon and every
 * `avoid` rect wins, otherwise the least-overlapping one does. The panel is never larger than the
 * viewport (maxHeight/maxWidth are returned so the panel scrolls instead of clipping).
 *
 * @returns {{ left:number, top:number, maxHeight:number, maxWidth:number, placement:string, overlaps:boolean }}
 */
export function placeInspector({ anchor, size, viewport, avoid = [], margin = 8, gap = 12 } = {}) {
  const vw = num(viewport?.width, 1024); const vh = num(viewport?.height, 768);
  const maxWidth = Math.max(0, vw - margin * 2); const maxHeight = Math.max(0, vh - margin * 2);
  const width = Math.min(num(size?.width, 280), maxWidth); const height = Math.min(num(size?.height, 240), maxHeight);
  const fit = (left, top) => ({ left: clamp(left, margin, vw - width - margin), top: clamp(top, margin, vh - height - margin) });

  if (!anchor) {
    // Nothing to sit next to: centre in the viewport rather than guessing.
    const { left, top } = fit((vw - width) / 2, (vh - height) / 2);
    return { left, top, maxHeight, maxWidth, placement: "center", overlaps: false };
  }

  const centreY = anchor.top + anchor.height / 2 - height / 2;
  const centreX = anchor.left + anchor.width / 2 - width / 2;
  const candidates = [
    ["right", fit(anchor.left + anchor.width + gap, centreY)],
    ["left", fit(anchor.left - gap - width, centreY)],
    ["below", fit(centreX, anchor.top + anchor.height + gap)],
    ["above", fit(centreX, anchor.top - gap - height)],
  ];
  let best = null;
  for (const [placement, { left, top }] of candidates) {
    const rect = { left, top, width, height };
    const cost = overlapArea(rect, anchor) * 4 + avoid.reduce((sum, r) => sum + overlapArea(rect, r), 0);
    if (!best || cost < best.cost) best = { left, top, placement, cost };
    if (cost === 0) break;
  }
  return { left: best.left, top: best.top, maxHeight, maxWidth, placement: best.placement, overlaps: best.cost > 0 };
}

// Pure geometry for Sketchizi's non-interactive, two-level workspace grid.
// These are CSS pixels, not physical centimeters; Excalidraw's snap settings
// and document data remain entirely independent.
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const modulo = (value, step) => ((value % step) + step) % step;

export function spotlightCenter(x, y, width, height) {
  const w = Math.max(0, finite(width));
  const h = Math.max(0, finite(height));
  return {
    x: Math.round(clamp(finite(x, w / 2), 0, w)),
    y: Math.round(clamp(finite(y, h / 2), 0, h)),
  };
}

export function spotlightElementCenter(element, state) {
  if (!element || element.isDeleted || element.deleted) return null;
  const zoom = finite(state?.zoom?.value ?? state?.zoom, 1);
  if (zoom <= 0) return null;
  return {
    x: (finite(element.x) + finite(element.width) / 2 + finite(state?.scrollX)) * zoom,
    y: (finite(element.y) + finite(element.height) / 2 + finite(state?.scrollY)) * zoom,
  };
}

// Keep both grid tiers pinned to a common scene origin as the canvas pans and zooms.
export function spotlightGridPattern(state) {
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  const size = clamp(finite(state?.gridSize, 20), 5, 100);
  // Four times as many fine cells as the original 20px pattern at 100% zoom.
  const spacing = clamp(size * zoom / 2.5, 4, 32);
  return {
    spacing,
    offsetX: modulo(finite(state?.scrollX) * zoom, spacing),
    offsetY: modulo(finite(state?.scrollY) * zoom, spacing),
  };
}

export function workspaceCoarseGridPattern(state) {
  const fine = spotlightGridPattern(state);
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  const spacing = fine.spacing * 10;
  return {
    spacing,
    offsetX: modulo(finite(state?.scrollX) * zoom, spacing),
    offsetY: modulo(finite(state?.scrollY) * zoom, spacing),
  };
}

/**
 * The dot pattern is part of the drawing: its dots sit on the canvas's own steps, so they move and grow with the shapes.
 * Zooming doubles or halves the step before the dots get crowded or sparse. Every fourth dot is a stronger one.
 * A dot is drawn in the middle of its tile, hence the half steps.
 */
export function dotGridPattern(state) {
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  let spacing = clamp(finite(state?.gridSize, 20), 5, 100) * zoom;
  while (spacing < 14) spacing *= 2;
  while (spacing >= 28) spacing /= 2;
  const strong = spacing * 4;
  const [x, y] = [finite(state?.scrollX) * zoom, finite(state?.scrollY) * zoom];
  return {
    spacing, offsetX: modulo(x + spacing / 2, spacing), offsetY: modulo(y + spacing / 2, spacing),
    strong, strongX: modulo(x + strong / 2, strong), strongY: modulo(y + strong / 2, strong),
  };
}

/** Puts the pattern's layer where the canvas is. */
export function placeGridPattern(node, state, style) {
  const px = (name, value) => node.style.setProperty(name, `${value}px`);
  if (style === "dots") {
    const dots = dotGridPattern(state);
    px("--sk-dot-size", dots.spacing); px("--sk-dot-x", dots.offsetX); px("--sk-dot-y", dots.offsetY);
    px("--sk-dot-strong-size", dots.strong); px("--sk-dot-strong-x", dots.strongX); px("--sk-dot-strong-y", dots.strongY);
    return;
  }
  const fine = spotlightGridPattern(state);
  const coarse = workspaceCoarseGridPattern(state);
  px("--sk-grid-size", fine.spacing); px("--sk-grid-offset-x", fine.offsetX); px("--sk-grid-offset-y", fine.offsetY);
  px("--sk-grid-coarse-size", coarse.spacing); px("--sk-grid-coarse-offset-x", coarse.offsetX); px("--sk-grid-coarse-offset-y", coarse.offsetY);
}

/**
 * Dot colours for a canvas colour as it is seen (#rrggbb). They are solid and blended by "lighten" or "darken", so a filled
 * shape hides most of a dot that would show through it if it were see-through.
 */
export function dotColors(background) {
  const hex = /^#[\da-f]{6}$/i.test(background || "") ? background : "#f8f9fa";
  const base = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const dark = base[0] * 0.2126 + base[1] * 0.7152 + base[2] * 0.0722 < 128;
  const mix = (ink, share) => `rgb(${base.map((value, index) => Math.round(value + (ink[index] - value) * share)).join(" ")})`;
  return dark
    ? { dot: mix([210, 224, 245], 0.12), strong: mix([210, 224, 245], 0.29), blend: "lighten" }
    : { dot: mix([46, 68, 96], 0.2), strong: mix([46, 68, 96], 0.4), blend: "darken" };
}

/**
 * The fine grid is a softly edged RECTANGLE surrounding drawing content.
 * The outer coarse grid always fills the entire canvas, including empty scenes.
 * Focus favors the currently selected elements, otherwise visible scene bounds.
 * Pointer anchors are used only during an actual drawing/editing gesture.
 */
export function workspaceFocusRect({
  elements = [],
  selectedElements = [],
  state = {},
  width,
  height,
  anchor = null,
} = {}) {
  const w = Math.max(0, finite(width));
  const h = Math.max(0, finite(height));
  if (!w || !h) return null;
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  const visible = (selectedElements.length ? selectedElements : elements)
    .filter((element) => element && !element.isDeleted && !element.deleted &&
      Number.isFinite(element.x) && Number.isFinite(element.y));
  if (!visible.length && !anchor) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const element of visible) {
    // Negative dimensions occur while dragging shapes backwards. Normalize
    // both endpoints instead of using abs(width) from the original start.
    const x1 = (element.x + finite(state?.scrollX)) * zoom;
    const y1 = (element.y + finite(state?.scrollY)) * zoom;
    const x2 = x1 + finite(element.width) * zoom;
    const y2 = y1 + finite(element.height) * zoom;
    minX = Math.min(minX, x1, x2);
    minY = Math.min(minY, y1, y2);
    maxX = Math.max(maxX, x1, x2);
    maxY = Math.max(maxY, y1, y2);
  }
  // A single rectangle/frame is an explicit focus boundary. Confine the
  // detailed grid INSIDE it, rather than allowing it to spill into surrounding
  // canvas. This is the case illustrated by the user's rounded rectangle.
  if (visible.length === 1 && ["rectangle", "frame", "magicframe"].includes(visible[0].type)) {
    const left = Math.round(clamp(minX, 0, w));
    const top = Math.round(clamp(minY, 0, h));
    const right = Math.round(clamp(maxX, 0, w));
    const bottom = Math.round(clamp(maxY, 0, h));
    if (right > left && bottom > top) {
      return { left, top, width: right - left, height: bottom - top };
    }
  }
  // The focus must cover the actual work bounds, not just be centered near it.
  // Use the pointer only for an empty scene; once elements exist, the drawing
  // geometry wins, so detail cannot drift away from the selected rectangle.
  const focusX = visible.length ? (minX + maxX) / 2 : finite(anchor?.x, w / 2);
  const focusY = visible.length ? (minY + maxY) / 2 : finite(anchor?.y, h / 2);
  const objectW = visible.length ? maxX - minX : 0;
  const objectH = visible.length ? maxY - minY : 0;
  const maxW = w * 0.94;
  const maxH = h * 0.90;
  const detailW = Math.round(Math.min(maxW, Math.max(Math.min(680, w * 0.78), objectW + 220)));
  const detailH = Math.round(Math.min(maxH, Math.max(Math.min(470, h * 0.72), objectH + 190)));
  const left = Math.round(clamp(focusX - detailW / 2, 0, Math.max(0, w - detailW)));
  const top = Math.round(clamp(focusY - detailH / 2, 0, Math.max(0, h - detailH)));
  return { left, top, width: detailW, height: detailH };
}

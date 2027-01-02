// Pure geometry for Sketchizi's non-interactive, two-level workspace grid.
// These are CSS pixels, not physical centimeters; Excalidraw's snap settings
// and document data remain entirely independent.
const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
export const DOT_STEP = 16;
const modulo = (value, step) => ((value % step) + step) % step;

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
 * The dot pattern is part of the drawing: its dots sit on the canvas's own steps, so they move and spread with the shapes.
 * Every dot is the same. Zooming in adds none; zooming out leaves out every second one before they get crowded.
 * They are 16 apart; with "Snap to grid" on they show the steps that shapes snap to.
 * A dot is a 2px square on whole screen pixels (`ratio` of them to a CSS pixel), so it is never blurred.
 */
export function dotGridPattern(state, ratio = 1) {
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  let spacing = (state?.gridModeEnabled ? clamp(finite(state?.gridSize, 20), 5, 100) : DOT_STEP) * zoom;
  while (spacing < 8) spacing *= 2;
  const dot = Math.max(1, Math.floor(2 * ratio + 0.49)) / ratio;
  const place = (scroll) => Math.round((modulo(finite(scroll) * zoom, spacing) - dot / 2) * ratio) / ratio;
  return { spacing, dot, offsetX: place(state?.scrollX), offsetY: place(state?.scrollY) };
}

/** Puts the line pattern's layer where the canvas is. (The dots are drawn: dotCanvas.js.) */
export function placeGridPattern(node, state) {
  const px = (name, value) => node.style.setProperty(name, `${value}px`);
  const fine = spotlightGridPattern(state);
  const coarse = workspaceCoarseGridPattern(state);
  px("--sk-grid-size", fine.spacing); px("--sk-grid-offset-x", fine.offsetX); px("--sk-grid-offset-y", fine.offsetY);
  px("--sk-grid-coarse-size", coarse.spacing); px("--sk-grid-coarse-offset-x", coarse.offsetX); px("--sk-grid-coarse-offset-y", coarse.offsetY);
}

const WIDE = { dark: 0.14, light: 0.17 }, FINE = { dark: 0.075, light: 0.09 }; // how much of the ink a line has
const isDark = (base) => base[0] * 0.2126 + base[1] * 0.7152 + base[2] * 0.0722 < 128;
const channels = (background) => {
  const hex = /^#[\da-f]{6}$/i.test(background || "") ? background : "#ffffff";
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
};
const blendInk = (base, ink, share) => `rgb(${base.map((value, index) => Math.round(value + (ink[index] - value) * share)).join(" ")})`;
const INK = { dark: [210, 210, 210], light: [46, 68, 96] };

/**
 * Lines sit on the same steps as the dots: 16 apart, every fourth one stronger. Zooming out leaves out every second one; it has
 * faded by then (`fade` goes from 1 to 0), so nothing jumps.
 */
export function lineGridPattern(state) {
  const zoom = Math.max(0.01, finite(state?.zoom?.value ?? state?.zoom, 1));
  let step = state?.gridModeEnabled ? clamp(finite(state?.gridSize, 20), 5, 100) : DOT_STEP;
  while (step * zoom < 9) step *= 2;
  const t = clamp((step * zoom - 9) / 6, 0, 1);
  return { step, fade: t * t * (3 - 2 * t) };
}

/**
 * How strong line number `index` is, from 0 (not there) to 2. Where the small squares are (`fine`) every line is stronger, so
 * that place stands out; elsewhere there are only the wide squares, and quiet.
 */
export function lineStrength(index, fade, fine) {
  if (index % 8 === 0) return fine ? 2 : 0.75;
  if (index % 4 === 0) return fine ? 1 + fade : fade * 0.75;
  if (!fine) return 0;
  return index % 2 === 0 ? 1 : fade;
}

/** The colour of a line of that strength on this canvas colour. Solid, so lines that cross do not add up. */
export function lineColor(background, strength) {
  const base = channels(background), side = isDark(base) ? "dark" : "light";
  const share = strength <= 1 ? FINE[side] * strength : FINE[side] + (WIDE[side] - FINE[side]) * (strength - 1);
  return blendInk(base, INK[side], share);
}

/**
 * The dot colour for a canvas colour as it is seen (#rrggbb). It is solid and blended by "lighten" or "darken", so lines and
 * words hide a dot that lies over them.
 */
export function dotColors(background) {
  const base = channels(background);
  return isDark(base) ? { dot: blendInk(base, INK.dark, 0.12), blend: "lighten" } : { dot: blendInk(base, INK.light, 0.155), blend: "darken" };
}

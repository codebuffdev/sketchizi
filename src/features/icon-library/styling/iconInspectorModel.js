// Pure view-model for the Icon Appearance inspector (no React, no DOM, no Excalidraw).
// The inspector only decides WHICH controls to show and builds style PATCHES; applying a patch is the
// existing engine's job (useIconAppearance.apply -> iconCanvasAdapter). Keeping this pure makes the
// adaptive-layout, hex-validation, swap and opacity-sync rules unit-testable.

import {
  DEFAULT_PRIMARY_COLOR, DEFAULT_SECONDARY_COLOR, STROKE_WIDTH_DEFAULT, STROKE_WIDTH_MAX, STROKE_WIDTH_MIN,
  clampOpacity, normalizeHexColor, normalizeStrokeWidth,
} from "./iconStylePresets.js";
import { SKETCH_DEFAULT_STROKE } from "../sketch/sketchIconSvg.js";

export const OPACITY_PRESETS = Object.freeze([25, 50, 75, 100]);

/**
 * Which sections the inspector renders for a styling mode. Hidden controls are not rendered at all
 * (never disabled placeholders), so the panel never reserves empty space.
 *
 * Original mode shows the opacity control only when the icon already carries a non-100% opacity, so
 * hidden state can never strand the user; the default Original panel stays header + state only.
 */
export function inspectorLayout(mode, opacity = 100) {
  if (mode === "duotone") return { primary: true, secondary: true, swap: true, opacity: true, originalState: false, quickTint: false };
  if (mode === "monochrome") return { primary: true, secondary: false, swap: false, opacity: true, originalState: false, quickTint: false };
  // Original: the quick-tint strip is the whole body (1-click recolor); no reserved/empty state block.
  return { primary: false, secondary: false, swap: false, opacity: clampOpacity(opacity) !== 100, originalState: true, quickTint: true };
}

/** Patch for the Original-mode quick-tint strip: ONE click switches to Monochrome and applies the color. */
export function quickTintPatch(hex) {
  const color = normalizeHexColor(hex);
  return color ? { mode: "monochrome", primaryColor: color } : null;
}

/** Banner for mixed selections; null when every selected item is an Essential icon. */
export function mixedSelectionBanner(targetCount, ignoredCount) {
  if (!(targetCount > 0) || !(ignoredCount > 0)) return null;
  return `Styling ${targetCount} Essential icon${targetCount === 1 ? "" : "s"} (non-Essential items preserved)`;
}

/**
 * Hex field parsing. Accepts "#rgb", "#rrggbb" and the same without "#". Returns { ok, hex }.
 * Anything else (named colours, rgb(), 4/8 digit hex, empty) is invalid and must never be applied.
 */
export function parseHexInput(text) {
  const raw = String(text ?? "").trim();
  const hex = normalizeHexColor(raw.startsWith("#") ? raw : `#${raw}`);
  return hex ? { ok: true, hex } : { ok: false, hex: null };
}

/** Patch for choosing a mode: keeps colours the user already picked and fills in what the mode needs. */
export function modePatch(style, mode) {
  return {
    mode,
    primaryColor: mode === "original" ? style.primaryColor : (style.primaryColor || DEFAULT_PRIMARY_COLOR),
    secondaryColor: mode === "duotone" ? (style.secondaryColor || DEFAULT_SECONDARY_COLOR) : style.secondaryColor,
  };
}

/** Patch for committing a colour in one slot. Colour edits in Original switch to Monochrome. */
export function colorPatch(style, slot, hex) {
  if (slot === "secondary") {
    return { mode: "duotone", primaryColor: style.primaryColor || DEFAULT_PRIMARY_COLOR, secondaryColor: hex };
  }
  return { mode: style.mode === "original" ? "monochrome" : style.mode, primaryColor: hex };
}

/** Exchanges primary and secondary in one patch (one engine call, one undo step). */
export function swapPatch(style) {
  return {
    mode: "duotone",
    primaryColor: style.secondaryColor || DEFAULT_SECONDARY_COLOR,
    secondaryColor: style.primaryColor || DEFAULT_PRIMARY_COLOR,
  };
}

/** Which quick preset (if any) equals the current opacity, so slider and preset buttons stay in sync. */
export function activeOpacityPreset(opacity) {
  const value = clampOpacity(opacity);
  return OPACITY_PRESETS.includes(value) ? value : null;
}

// ---- Stroke weight (Sketch icons) ---------------------------------------------------------------

export const STROKE_WIDTH_PRESETS = Object.freeze([1.5, 2, 2.5, 3]);
export { STROKE_WIDTH_DEFAULT, STROKE_WIDTH_MAX, STROKE_WIDTH_MIN };

/** The weight to show: the chosen one, else the artwork's authored default. */
export function shownStrokeWidth(style) {
  return normalizeStrokeWidth(style?.strokeWidth) ?? STROKE_WIDTH_DEFAULT;
}

/** Which quick preset (if any) equals the current weight, so slider and preset chips stay in sync. */
export function activeStrokeWidthPreset(width) {
  const value = normalizeStrokeWidth(width);
  return value != null && STROKE_WIDTH_PRESETS.includes(value) ? value : null;
}

/**
 * Patch for committing a stroke weight. Weight only exists on restyled artwork, so (exactly like a
 * colour edit) choosing one from Original switches to Monochrome, keeping the artwork's own ink colour
 * so the icon does not unexpectedly change colour. Invalid input yields null and must never be applied.
 */
export function strokeWidthPatch(style, width) {
  const strokeWidth = normalizeStrokeWidth(width);
  if (strokeWidth == null) return null;
  if (style?.mode === "original" || !style?.mode) return { mode: "monochrome", primaryColor: SKETCH_DEFAULT_STROKE, strokeWidth };
  return { strokeWidth };
}

// Appearance configuration shared by every adapter (SVG, raster, native shapes).
// Missing style metadata always means "original" - legacy documents need no migration.

import { SKETCH_DEFAULT_STROKE_WIDTH, SKETCH_MAX_STROKE_WIDTH, SKETCH_MIN_STROKE_WIDTH } from "../sketch/sketchIconSvg.js";

export const ICON_STYLE_MODES = Object.freeze(["original", "monochrome", "duotone"]);
export const DEFAULT_PRIMARY_COLOR = "#059669"; // emerald-600
export const DEFAULT_SECONDARY_COLOR = "#334155"; // slate-700

export const DEFAULT_ICON_STYLE = Object.freeze({
  mode: "original",
  primaryColor: null,
  secondaryColor: null,
  opacity: 100,
});

export const ICON_COLOR_SWATCHES = Object.freeze([
  "#e5e5e5", "#94a3b8", "#10b981", "#0d9488", "#38bdf8", "#f59e0b", "#f87171", "#2dd4bf",
]); // 8 presets: quick-tint strip and Color palette // 8 presets: one tidy row in the inspector

const HEX6 = /^#[0-9a-f]{6}$/i;
const HEX3 = /^#[0-9a-f]{3}$/i;

/** "#abc" / "#AABBCC" -> "#aabbcc"; anything else -> null. */
export function normalizeHexColor(value) {
  const text = String(value ?? "").trim();
  if (HEX6.test(text)) return text.toLowerCase();
  if (HEX3.test(text)) return `#${text[1]}${text[1]}${text[2]}${text[2]}${text[3]}${text[3]}`.toLowerCase();
  return null;
}

export function clampOpacity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 100;
  return Math.min(100, Math.max(0, Math.round(n)));
}

export const STROKE_WIDTH_MIN = SKETCH_MIN_STROKE_WIDTH;
export const STROKE_WIDTH_MAX = SKETCH_MAX_STROKE_WIDTH;
export const STROKE_WIDTH_DEFAULT = SKETCH_DEFAULT_STROKE_WIDTH;

/** Stroke weight in viewBox units: clamped to [1, 4] in quarter steps; null when unset or invalid. */
export function normalizeStrokeWidth(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(STROKE_WIDTH_MAX, Math.max(STROKE_WIDTH_MIN, n)) * 4) / 4;
}

/**
 * Always returns a complete, valid style object.
 * `strokeWidth` is an ADDITIVE optional field: it is present only when a weight was chosen, and it is
 * meaningless in Original mode (Original is the untouched artwork), so it is dropped there. Documents
 * saved before this field existed therefore round-trip byte-for-byte.
 */
export function normalizeIconStyle(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const mode = ICON_STYLE_MODES.includes(source.mode) ? source.mode : "original";
  const style = {
    mode,
    primaryColor: normalizeHexColor(source.primaryColor),
    secondaryColor: normalizeHexColor(source.secondaryColor),
    opacity: clampOpacity(source.opacity ?? 100),
  };
  const strokeWidth = mode === "original" ? null : normalizeStrokeWidth(source.strokeWidth);
  if (strokeWidth != null) style.strokeWidth = strokeWidth;
  return style;
}

/** True when the style is indistinguishable from the untouched artwork. */
export function isDefaultIconStyle(style) {
  const s = normalizeIconStyle(style);
  return s.mode === "original" && s.opacity === 100;
}

/** Fills in colours a mode needs but the user has not chosen yet. */
export function withModeDefaults(style) {
  const s = normalizeIconStyle(style);
  if (s.mode === "original") return s;
  return {
    ...s,
    primaryColor: s.primaryColor || DEFAULT_PRIMARY_COLOR,
    secondaryColor: s.mode === "duotone" ? (s.secondaryColor || DEFAULT_SECONDARY_COLOR) : s.secondaryColor,
  };
}

export const ICON_STYLE_PRESETS = Object.freeze([
  { id: "original", label: "Original", style: { mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 } },
  { id: "emerald-mono", label: "Emerald", style: { mode: "monochrome", primaryColor: DEFAULT_PRIMARY_COLOR, secondaryColor: null, opacity: 100 } },
  { id: "slate-mono", label: "Slate", style: { mode: "monochrome", primaryColor: DEFAULT_SECONDARY_COLOR, secondaryColor: null, opacity: 100 } },
  { id: "emerald-slate", label: "Emerald + Slate", style: { mode: "duotone", primaryColor: DEFAULT_PRIMARY_COLOR, secondaryColor: DEFAULT_SECONDARY_COLOR, opacity: 100 } },
]);

/**
 * Native adapter for System Design primitives (stroke-only React SVG using currentColor).
 * Locked mapping: primary = fill, secondary = stroke. Primitives only have a stroke, so
 * Duotone paints that stroke with the secondary colour; no fill is manufactured.
 * Returns { color, opacity } or null when the artwork should stay original.
 */
export function nativePrimitiveStyle(rawStyle) {
  const style = withModeDefaults(normalizeIconStyle(rawStyle));
  if (isDefaultIconStyle(style)) return null;
  const color = style.mode === "monochrome" ? style.primaryColor : style.mode === "duotone" ? style.secondaryColor : null;
  return { color, opacity: style.opacity / 100 };
}

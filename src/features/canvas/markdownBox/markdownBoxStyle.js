/**
 * Box style for the Markdown Text Box: surface preset, padding and corner radius. Framework-free so the DOM
 * editor (CSS variables) and the canvas painter resolve exactly the same numbers.
 *
 * The default style ("card" / "normal" / "soft") reproduces the original look byte for byte, so boxes saved
 * before styles existed keep their geometry and bitmap ids.
 */
import { MD_METRICS, getMdTheme, normalizeMdTheme } from "./markdownBoxTheme.js";

export const BOX_PRESETS = Object.freeze([
  { id: "plain", label: "Plain", title: "No fill, no border" },
  { id: "card", label: "Card", title: "Soft filled card" },
  { id: "outline", label: "Outline", title: "Border, no fill" },
  { id: "note", label: "Note", title: "Tinted note with border" },
]);

export const BOX_PADDINGS = Object.freeze({
  compact: Object.freeze({ x: 6, y: 4, label: "S", title: "Tight padding" }),
  normal: Object.freeze({ x: MD_METRICS.paddingX, y: MD_METRICS.paddingY, label: "M", title: "Normal padding" }),
  roomy: Object.freeze({ x: 24, y: 18, label: "L", title: "Roomy padding" }),
});

export const BOX_RADII = Object.freeze({
  square: Object.freeze({ value: 2, label: "Square" }),
  soft: Object.freeze({ value: MD_METRICS.radius, label: "Soft" }),
  round: Object.freeze({ value: 22, label: "Round" }),
});

export const DEFAULT_BOX_STYLE = Object.freeze({ preset: "card", padding: "normal", radius: "soft" });

const pick = (value, allowed, fallback) => (Object.prototype.hasOwnProperty.call(allowed, value) ? value : fallback);
const PRESET_IDS = Object.freeze(Object.fromEntries(BOX_PRESETS.map((preset) => [preset.id, true])));

export function normalizeBoxStyle(style) {
  const source = style && typeof style === "object" ? style : {};
  return {
    preset: pick(source.preset, PRESET_IDS, DEFAULT_BOX_STYLE.preset),
    padding: pick(source.padding, BOX_PADDINGS, DEFAULT_BOX_STYLE.padding),
    radius: pick(source.radius, BOX_RADII, DEFAULT_BOX_STYLE.radius),
  };
}

export const isDefaultBoxStyle = (style) => {
  const s = normalizeBoxStyle(style);
  return s.preset === DEFAULT_BOX_STYLE.preset && s.padding === DEFAULT_BOX_STYLE.padding && s.radius === DEFAULT_BOX_STYLE.radius;
};

export const boxStyleKey = (style) => {
  const s = normalizeBoxStyle(style);
  return `${s.preset}.${s.padding}.${s.radius}`;
};

export const sameBoxStyle = (a, b) => boxStyleKey(a) === boxStyleKey(b);

const LINE = Object.freeze({ dark: "rgba(255, 255, 255, 0.3)", light: "rgba(38, 35, 31, 0.32)" });
const NOTE = Object.freeze({
  dark: Object.freeze({ surface: "rgba(120, 96, 36, 0.38)", line: "rgba(252, 211, 77, 0.55)" }),
  light: Object.freeze({ surface: "rgba(255, 240, 183, 0.96)", line: "rgba(180, 130, 20, 0.5)" }),
});

/**
 * Concrete numbers for a style under a theme. `borderWidth` is the same 1.5px inset for every preset (so
 * content geometry never shifts between presets); only the colour changes, and "transparent" means unpainted.
 */
export function resolveBoxStyle(style, theme = "light") {
  const s = normalizeBoxStyle(style);
  const mode = normalizeMdTheme(theme);
  const palette = getMdTheme(mode);
  let surface = palette.surface;
  let borderColor = "transparent";
  if (s.preset === "plain") surface = "transparent";
  else if (s.preset === "outline") { surface = "transparent"; borderColor = LINE[mode]; }
  else if (s.preset === "note") { surface = NOTE[mode].surface; borderColor = NOTE[mode].line; }
  return {
    preset: s.preset,
    surface,
    borderColor,
    borderWidth: MD_METRICS.border,
    paddingX: BOX_PADDINGS[s.padding].x,
    paddingY: BOX_PADDINGS[s.padding].y,
    radius: BOX_RADII[s.radius].value,
  };
}

export const DEFAULT_ICON_STYLE = Object.freeze({ mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 });
export const ICON_STYLE_MODES = Object.freeze(["original", "monochrome", "duotone"]);
export const ICON_STYLE_PRESETS = Object.freeze([
  { id: "ink", label: "Ink", mode: "monochrome", primaryColor: "#263238" },
  { id: "emerald", label: "Emerald", mode: "monochrome", primaryColor: "#16856b" },
  { id: "ocean", label: "Ocean duotone", mode: "duotone", primaryColor: "#2476a8", secondaryColor: "#66b7a1" },
]);
export function normalizeIconStyle(style = {}) {
  const mode = ICON_STYLE_MODES.includes(style.mode) ? style.mode : "original";
  const normalizeColor = (value) => /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : null;
  const opacity = Number.isFinite(Number(style.opacity)) ? Math.max(0, Math.min(100, Math.round(Number(style.opacity)))) : 100;
  return { mode, primaryColor: normalizeColor(style.primaryColor) || (mode === "original" ? null : "#263238"), secondaryColor: normalizeColor(style.secondaryColor) || (mode === "duotone" ? "#16856b" : null), opacity };
}

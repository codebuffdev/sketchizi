// Pure model for the hamburger menu's Appearance block: palettes, defaults and
// display-colour matching. "Display" colours are what the person sees on the
// canvas; "scene" colours are what Excalidraw stores (pre dark-theme filter).

import { canvasColorForDisplay, canvasColorForScene, normalizeCanvasHex } from "./canvasColors.js";

export const DARK_PRESETS = Object.freeze([
  { color: "#121212", label: "Obsidian" },
  { color: "#16181d", label: "Slate" },
  { color: "#1b2026", label: "Deep Steel" },
  { color: "#14211b", label: "Forest Night" },
  { color: "#221f14", label: "Warm Umber" },
  { color: "#211b24", label: "Dusk Plum" },
]);

export const LIGHT_PRESETS = Object.freeze([
  { color: "#ffffff", label: "White" },
  { color: "#f1f5f9", label: "Cool Slate" },
  { color: "#faf7f2", label: "Warm Paper" },
  { color: "#f0f7f4", label: "Mint Mist" },
  { color: "#f5f3ff", label: "Lavender Haze" },
  { color: "#fef6ee", label: "Peach Linen" },
]);

export const DEFAULT_DARK_DISPLAY = "#121212";
export const DEFAULT_DARK_PAGE = "#121212"; // Notebook, Brainstorming, Network and To-do
export const DEFAULT_LIGHT_DISPLAY = "#ffffff";
export const DEFAULT_LIGHT_PAGE = "#f8f9fa";

export const getPresets = (isDark) => (isDark ? DARK_PRESETS : LIGHT_PRESETS);
export const getDefaultDisplayColor = (isDark) => (isDark ? DEFAULT_DARK_DISPLAY : DEFAULT_LIGHT_DISPLAY);

export const displayToScene = (display, isDark) => canvasColorForScene(display, isDark);
export const sceneToDisplay = (scene, isDark) => canvasColorForDisplay(scene, isDark);

export const channels = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));

/** True when two #rrggbb colours differ by at most `tolerance` per channel (the dark filter round-trip drifts by 1). */
export function colorsClose(a, b, tolerance = 3) {
  if (!/^#[\da-f]{6}$/i.test(a || "") || !/^#[\da-f]{6}$/i.test(b || "")) return false;
  const [x, y] = [channels(a), channels(b)];
  return x.every((value, index) => Math.abs(value - y[index]) <= tolerance);
}

export const findPreset = (sceneColor, isDark) => {
  const display = sceneToDisplay(sceneColor, isDark);
  return getPresets(isDark).find((preset) => colorsClose(preset.color, display)) || null;
};

export const isDefaultBackground = (sceneColor, isDark) => colorsClose(sceneToDisplay(sceneColor, isDark), getDefaultDisplayColor(isDark));

/** Relative luminance (0–1) of a #rrggbb colour. */
export function luminance(hex) {
  const [r, g, b] = channels(hex).map((value) => value / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Grid line colour that stays subtle on the given display background. */
export const gridLineColor = (displayHex) => (luminance(displayHex) < 0.5 ? "rgba(255, 255, 255, 0.045)" : "rgba(15, 23, 42, 0.06)");

export { normalizeCanvasHex };

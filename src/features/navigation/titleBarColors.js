/**
 * Colour of the installed app's title bar, per theme.
 *
 * In Window Controls Overlay mode the browser paints the minimise / maximise / close buttons (and its own
 * icons) on top of the page, using the page's <meta name="theme-color"> as their background. The part of the
 * bar that Sketchizi draws itself uses `--wco-bar-bg` in src/styles/window-controls-overlay.css. The two must
 * be the same colour or a seam shows where they meet, so keep these values in step with that file.
 */
export const TITLE_BAR_COLORS = Object.freeze({
  dark: "#0b0d11",
  light: "#f5f6f8",
});

export function titleBarColor(isDark) {
  return isDark ? TITLE_BAR_COLORS.dark : TITLE_BAR_COLORS.light;
}

export function applyTitleBarColor(isDark, doc = typeof document === "undefined" ? null : document) {
  doc?.querySelector('meta[name="theme-color"]')?.setAttribute("content", titleBarColor(isDark));
}

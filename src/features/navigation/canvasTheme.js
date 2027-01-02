import { CaptureUpdateAction } from "@excalidraw/excalidraw";

export const LIGHT_CANVAS_BACKGROUND = "#ffffff";
// Excalidraw renders its dark theme by applying the CSS filter
// `invert(93%) hue-rotate(180deg)` to the canvas, so the stored
// viewBackgroundColor is the *pre-filter* color. White is the darkest a canvas can be: it is seen as #121212.
export const DARK_CANVAS_BACKGROUND = "#ffffff";
// What canvases had by default before, in light and in dark: they follow to today's default. ("Slate" picked by hand is
// stored as #f6f8fe, so it stays.)
const LEGACY_DEFAULT_BACKGROUNDS = ["#f8f9fa", "#f5f8fe", "#f3faff"];

export const isThemeDefault = (color) => [LIGHT_CANVAS_BACKGROUND, DARK_CANVAS_BACKGROUND, ...LEGACY_DEFAULT_BACKGROUNDS].includes(color);

export function getCanvasBackground(isDarkTheme) {
  return isDarkTheme ? DARK_CANVAS_BACKGROUND : LIGHT_CANVAS_BACKGROUND;
}

/** The background of a new canvas: the one on screen, unless that is only a theme's default. */
export function newCanvasBackground(appState) {
  const current = String(appState?.viewBackgroundColor || "").trim().toLowerCase();
  const isDark = appState?.theme ? appState.theme === "dark" : globalThis.document?.documentElement?.dataset.sketchiziTheme === "dark";
  return !current || isThemeDefault(current) ? getCanvasBackground(isDark) : current;
}

/**
 * Update theme defaults while preserving independent drawing backgrounds.
 * Read from the live API, never from a stale onChange payload.
 */
export function applyCanvasThemeBackground(api, isDarkTheme, force = false) {
  if (!api?.getAppState || !api?.updateScene) return false;

  const appState = api.getAppState() || {};
  const desiredBackground = getCanvasBackground(isDarkTheme);
  const desiredTheme = isDarkTheme ? "dark" : "light";
  const actualBackground = String(appState.viewBackgroundColor || "").trim().toLowerCase();
  const nextAppState = {};

  // Preserve user-selected canvas colors; only swap the two theme defaults.
  if (
    (force || !actualBackground || isThemeDefault(actualBackground)) &&
    actualBackground !== desiredBackground
  ) {
    nextAppState.viewBackgroundColor = desiredBackground;
  }
  if (appState.theme !== desiredTheme) nextAppState.theme = desiredTheme;
  if (!Object.keys(nextAppState).length) return false;

  api.updateScene({
    appState: nextAppState,
    captureUpdate: CaptureUpdateAction.NEVER,
  });
  return true;
}

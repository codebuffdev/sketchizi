import { CaptureUpdateAction } from "@excalidraw/excalidraw";

export const LIGHT_CANVAS_BACKGROUND = "#f8f9fa";
// Excalidraw renders its dark theme by applying the CSS filter
// `invert(93%) hue-rotate(180deg)` to the canvas, so the stored
// viewBackgroundColor is the *pre-filter* color. Storing the literal dark color
// makes the filter turn it into a light color. #f5f8fe is the pre-image that the
// filter renders as #16181d (Slate, the default dark canvas).
export const DARK_CANVAS_BACKGROUND = "#f5f8fe";
// The dark default until January 2027 (rendered as #121212). A canvas that has it keeps it while the theme is dark.
const EARLIER_DARK_BACKGROUND = "#ffffff";
// Earlier builds defaulted to #ffffff (light) and #f3faff (dark, ~#12181c). Drawings still
// holding those are treated as "theme default" so they follow Light/Dark switches.
const LEGACY_DEFAULT_BACKGROUNDS = ["#ffffff", "#f3faff"];

const isThemeDefault = (color) => [LIGHT_CANVAS_BACKGROUND, DARK_CANVAS_BACKGROUND, ...LEGACY_DEFAULT_BACKGROUNDS].includes(color);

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
    !(isDarkTheme && !force && actualBackground === EARLIER_DARK_BACKGROUND) &&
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

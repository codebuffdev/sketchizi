import { useCallback, useEffect, useRef, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { getCanvasBackground } from "./canvasTheme.js";
import { DEFAULT_DARK_PAGE, DEFAULT_LIGHT_PAGE, displayToScene, findPreset, getDefaultDisplayColor, getPresets, isDefaultBackground, normalizeCanvasHex, sceneToDisplay } from "./appearanceModel.js";
import { paintPageColor, setPageColor, usePageColors } from "./pageColor.js";
import "../../styles/page-color.css";

const SIX_DIGIT_HEX = /^#?[\da-f]{6}$/i;

export const Svg = ({ children, size = 13, stroke = 1.8 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>;

/** Keeps the pages that are not a drawing (Notebook, Todo, …) in their colour. Runs once, whatever is open. */
export function usePagePaint(isDarkTheme) {
  const pageColor = usePageColors()[isDarkTheme ? "dark" : "light"];
  useEffect(() => paintPageColor(pageColor), [pageColor]);
}

/** The colour behind the drawing, or of the page when the open tab is not a drawing. `active`: its choices are on screen. */
export function useBackgroundColor({ active = true, themeMode, isDarkTheme, canvasAppearance = "clean", onCanvasAppearanceChange, api, canEdit = true, isPage = false }) {
  const [background, setBackground] = useState(() => getCanvasBackground(isDarkTheme));
  const [hexDraft, setHexDraft] = useState(null);
  const [pulse, setPulse] = useState(false);
  const pulseTimer = useRef(0);
  const pageColor = usePageColors()[isDarkTheme ? "dark" : "light"];
  const disabled = !isPage && (!canEdit || !api);

  // Read the live canvas colour when the menu opens and after theme changes (the theme default may have swapped).
  const syncBackground = useCallback(() => {
    const live = api?.getAppState?.().viewBackgroundColor;
    setBackground(live || getCanvasBackground(isDarkTheme));
  }, [api, isDarkTheme]);
  useEffect(() => {
    if (!active) return undefined;
    syncBackground();
    setHexDraft(null);
    const timer = window.setTimeout(syncBackground, 120);
    const off = api?.onChange?.((_elements, appState) => { if (appState?.viewBackgroundColor) setBackground(appState.viewBackgroundColor); });
    return () => { window.clearTimeout(timer); if (typeof off === "function") off(); };
  }, [active, syncBackground, api, themeMode, isDarkTheme]);

  const flashSaved = () => {
    setPulse(true);
    window.clearTimeout(pulseTimer.current);
    pulseTimer.current = window.setTimeout(() => setPulse(false), 1400);
  };

  const applyScene = (scene) => {
    if (disabled) return;
    setHexDraft(null);
    // Picking a colour leaves Sketch/Chalkboard looks, exactly like the old Appearance popover did.
    if (canvasAppearance !== "clean") onCanvasAppearanceChange?.("clean");
    setBackground(scene);
    if (String(api.getAppState?.().viewBackgroundColor || "").toLowerCase() !== scene.toLowerCase()) {
      api.updateScene({ appState: { viewBackgroundColor: scene }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    }
    flashSaved();
  };
  const choosePage = (color) => { setHexDraft(null); setPageColor(color, isDarkTheme); flashSaved(); };
  const chooseDisplay = (displayHex) => (isPage ? choosePage(displayHex) : applyScene(displayToScene(displayHex, isDarkTheme)));

  const displayColor = isPage ? pageColor || (isDarkTheme ? DEFAULT_DARK_PAGE : DEFAULT_LIGHT_PAGE) : sceneToDisplay(background, isDarkTheme);
  const selected = isPage ? pageColor && getPresets(isDarkTheme).find((preset) => preset.color === pageColor) : findPreset(background, isDarkTheme);
  const atDefault = isPage ? !pageColor : isDefaultBackground(background, isDarkTheme);
  const commitHex = () => {
    if (hexDraft === null) return;
    const color = normalizeCanvasHex(hexDraft);
    if (color) chooseDisplay(color); else setHexDraft(null);
  };

  useEffect(() => () => window.clearTimeout(pulseTimer.current), []);
  const reset = () => { if (isPage) choosePage(null); else applyScene(getCanvasBackground(isDarkTheme)); };
  return { disabled, displayColor, selected, atDefault, hexDraft, setHexDraft, commitHex, chooseDisplay, reset, pulse, isPage, isDarkTheme, isPageDefault: isPage && !pageColor };
}

/** The six colours, any other colour, and its number. */
export function BackgroundSwatches({ color }) {
  const { disabled, displayColor, selected, hexDraft, setHexDraft, commitHex, chooseDisplay, isPage, isDarkTheme, isPageDefault } = color;
  return (
    <div className="ska-bar">
      <div className="ska-swatches" role="group" aria-label={isPage ? "Page background presets" : "Canvas background presets"}>
        {getPresets(isDarkTheme).map((preset) => {
          const on = selected?.color === preset.color;
          return (
            <button key={preset.color} type="button" className="ska-swatch" style={{ background: preset.color, color: isDarkTheme ? "#fff" : "#1e2433" }} disabled={disabled} aria-label={preset.label} title={`${preset.label} ${preset.color.toUpperCase()}`} aria-pressed={on} onClick={() => chooseDisplay(preset.color)}>
              {on && <Svg size={10} stroke={2.6}><path d="m5 12 4 4L19 6" /></Svg>}
            </button>
          );
        })}
        <label className={`ska-swatch ska-picker${disabled ? " is-disabled" : ""}`} title="Custom colour">
          <Svg size={12}><path d="m2 22 1-1h3l9-9" /><path d="M3 21v-3l9-9" /><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3L15 6Z" /></Svg>
          <input type="color" aria-label={isPage ? "Custom page background colour" : "Custom canvas background colour"} disabled={disabled} value={displayColor} onInput={(event) => chooseDisplay(event.currentTarget.value)} onChange={(event) => chooseDisplay(event.currentTarget.value)} />
        </label>
      </div>
      <input
        className="ska-hex" type="text" aria-label={isPage ? "Page background hex colour" : "Canvas background hex colour"} disabled={disabled} spellCheck={false} autoComplete="off" maxLength={7}
        placeholder="Default"
        value={hexDraft ?? (isPageDefault ? "" : displayColor.toUpperCase())}
        onChange={(event) => {
          const value = event.target.value;
          setHexDraft(value);
          if (SIX_DIGIT_HEX.test(value.trim())) chooseDisplay(normalizeCanvasHex(value));
        }}
        onBlur={commitHex}
        onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); commitHex(); event.currentTarget.blur(); }
          else if (event.key === "Escape") { setHexDraft(null); }
        }}
      />
    </div>
  );
}

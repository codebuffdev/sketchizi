import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { getCanvasBackground } from "./canvasTheme.js";
import { displayToScene, findPreset, getDefaultDisplayColor, getPresets, isDefaultBackground, normalizeCanvasHex, sceneToDisplay } from "./appearanceModel.js";
import { getWritingSettings, setGrammarEnabled, subscribeWritingSettings } from "../writing/writingSettings.js";
import { setTabStyle, TAB_STYLES, useTabStyle } from "../workspace/tabStyle.js";
import { paintPageColor, setPageColor, usePageColors } from "./pageColor.js";
import "../../styles/hamburger-appearance.css";
import "../../styles/page-color.css";
import "../../styles/hamburger-menu-declutter.css";

const SLOT_SELECTOR = "[data-sketchizi-appearance-slot]";
const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];
const SIX_DIGIT_HEX = /^#?[\da-f]{6}$/i;

const Svg = ({ children, size = 13, stroke = 1.8 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>;
const ThemeIcon = ({ mode }) => (
  <Svg>
    {mode === "light" ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" /></>
      : mode === "system" ? <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></>
      : <path d="M20.9 13.1A8.5 8.5 0 0 1 10.9 3.1a8.5 8.5 0 1 0 10 10Z" />}
  </Svg>
);

const TabStyleIcon = ({ id }) => (
  <Svg>{id === "bar" ? <><rect x="2.5" y="7.5" width="19" height="9" rx="2.5" /><path d="M9 7.5v9M15.5 7.5v9" /></>
    : id === "button" ? <><rect x="2.5" y="4" width="13" height="7" rx="2.5" /><path d="M4 15.5h11M4 20h11M19 6.5l1.5 1.5L22 6.5" /></>
      : <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M10 4.5v15M5.5 9h2M5.5 13h2" /></>}</Svg>
);
function TabStylePicker() {
  const { style } = useTabStyle();
  return (
    <>
      <span className="ska-title ska-tabs-title">Tabs</span>
      <div className="ska-modes" role="group" aria-label="How tabs are shown">
        {TAB_STYLES.map(([id, label]) => <button key={id} type="button" aria-pressed={style === id} onClick={() => setTabStyle(id)}><TabStyleIcon id={id} />{label}</button>)}
      </div>
    </>
  );
}

const GRAMMAR_STATUS = { loading: "Getting ready…", failed: "Could not load. It tries again while you write." };
function GrammarSwitch() {
  const { enabled, status } = useSyncExternalStore(subscribeWritingSettings, getWritingSettings);
  return (
    <button type="button" className="ska-switch" role="switch" aria-checked={enabled} title="Underlines grammar mistakes while you write. The text stays on this device, unless you press “Check with AI”." onClick={() => setGrammarEnabled(!enabled)}>
      <span>Grammar check{enabled && GRAMMAR_STATUS[status] && <small>{GRAMMAR_STATUS[status]}</small>}</span><i aria-hidden="true" />
    </button>
  );
}

const MORE_ICONS = {
  todo: <><rect x="4" y="3.5" width="16" height="17" rx="2" /><path d="m7.5 9 1.5 1.5L12 7.5M14 9h3M7.5 15l1.5 1.5 3-3M14 15h3" /></>,
  dev: <><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></>,
  keys: <><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.1M10 10h.1M14 10h.1M18 10h.1M8 14h8" /></>,
  guides: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM8 8h8M8 12h5" /></>,
};
/** What the side rail used to hold and is not about the open drawing. */
function MenuMore({ rows, studios, before }) {
  const go = (run) => () => { before(); run(); };
  return (
    <div className="ska-more">
      {studios.length > 0 && <>
        <span className="ska-title">Diagram from a file</span>
        <div className="ska-studios">{studios.map(([id, label, run]) => <button key={id} type="button" data-studio={id} onClick={go(run)}>{label}</button>)}</div>
      </>}
      {rows.map(([id, label, run, name]) => <button key={id} type="button" className="ska-more-row" aria-label={name} onClick={go(run)}><Svg size={16} stroke={1.7}>{MORE_ICONS[id]}</Svg>{label}</button>)}
    </div>
  );
}

/**
 * Appearance controls (theme + background of the drawing, or of the page when the open tab is not a drawing) rendered inside the hamburger menu.
 * The menu is injected imperatively by useNativeSketchiziMenu, which leaves an empty
 * `[data-sketchizi-appearance-slot]` element; this component portals into it whenever it exists.
 */
export default function HamburgerAppearanceBlock({ themeMode, setThemeMode, isDarkTheme, canvasAppearance = "clean", onCanvasAppearanceChange, api, canEdit = true, isPage = false, more = null }) {
  const [slot, setSlot] = useState(null);
  const [background, setBackground] = useState(() => getCanvasBackground(isDarkTheme));
  const [hexDraft, setHexDraft] = useState(null);
  const [pulse, setPulse] = useState(false);
  const pulseTimer = useRef(0);
  const pageColor = usePageColors()[isDarkTheme ? "dark" : "light"];
  const disabled = !isPage && (!canEdit || !api);
  useEffect(() => paintPageColor(pageColor), [pageColor]);

  // Track the injected slot (the menu mounts and unmounts with Excalidraw's dropdown).
  useEffect(() => {
    let frame = 0;
    const find = () => { frame = 0; const next = document.querySelector(SLOT_SELECTOR); setSlot((current) => (current === next ? current : next)); };
    const observer = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(find); });
    observer.observe(document.body, { childList: true, subtree: true });
    find();
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
  useEffect(() => () => window.clearTimeout(pulseTimer.current), []);

  // Read the live canvas colour when the menu opens and after theme changes (the theme default may have swapped).
  const syncBackground = useCallback(() => {
    const live = api?.getAppState?.().viewBackgroundColor;
    setBackground(live || getCanvasBackground(isDarkTheme));
  }, [api, isDarkTheme]);
  useEffect(() => {
    if (!slot) return undefined;
    syncBackground();
    setHexDraft(null);
    const timer = window.setTimeout(syncBackground, 120);
    const off = api?.onChange?.((_elements, appState) => { if (appState?.viewBackgroundColor) setBackground(appState.viewBackgroundColor); });
    return () => { window.clearTimeout(timer); if (typeof off === "function") off(); };
  }, [slot, syncBackground, api, themeMode, isDarkTheme]);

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

  const displayColor = isPage ? pageColor || getDefaultDisplayColor(isDarkTheme) : sceneToDisplay(background, isDarkTheme);
  const selected = isPage ? pageColor && getPresets(isDarkTheme).find((preset) => preset.color === pageColor) : findPreset(background, isDarkTheme);
  const atDefault = isPage ? !pageColor : isDefaultBackground(background, isDarkTheme);
  const commitHex = () => {
    if (hexDraft === null) return;
    const color = normalizeCanvasHex(hexDraft);
    if (color) chooseDisplay(color); else setHexDraft(null);
  };

  if (!slot) return null;
  return createPortal(<>
    <section className="ska" aria-label="Appearance" data-dark={isDarkTheme ? "true" : "false"} onKeyDown={(event) => { if (event.key !== "Escape") event.stopPropagation(); }}>
      <div className="ska-head">
        <span className="ska-title">Appearance</span>
        <span className="ska-head-actions">
          <span className={`ska-saved${pulse ? " is-pulse" : ""}`} role="status" aria-live="polite">
            {pulse && <><Svg size={10} stroke={2.6}><path d="m5 12 4 4L19 6" /></Svg> Saved</>}
          </span>
          {!atDefault && (
            <button type="button" className="ska-reset is-active" disabled={disabled} title={isPage ? "Use the normal background" : "Use the theme's default canvas colour"} onClick={() => { if (isPage) choosePage(null); else applyScene(getCanvasBackground(isDarkTheme)); }}>Reset</button>
          )}
        </span>
      </div>

      <div className="ska-modes" role="group" aria-label="Theme">
        {THEMES.map(([mode, label]) => (
          <button key={mode} type="button" aria-pressed={themeMode === mode} onClick={() => setThemeMode(mode)}><ThemeIcon mode={mode} />{label}</button>
        ))}
      </div>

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
          value={hexDraft ?? (isPage && !pageColor ? "" : displayColor.toUpperCase())}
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
      <TabStylePicker />
    </section>
    <GrammarSwitch />
    {more && <MenuMore {...more} />}
    </>,
    slot,
  );
}

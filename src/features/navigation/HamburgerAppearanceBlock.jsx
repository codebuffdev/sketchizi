import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { getWritingSettings, setGrammarEnabled, subscribeWritingSettings } from "../writing/writingSettings.js";
import { setTabStyle, TAB_STYLES, useTabStyle } from "../workspace/tabStyle.js";
import { BackgroundSwatches, Svg, useBackgroundColor, usePagePaint } from "./appearanceParts.jsx";
import "../../styles/hamburger-appearance.css";
import "../../styles/hamburger-menu-declutter.css";

const SLOT_SELECTOR = "[data-sketchizi-appearance-slot]";
const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];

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

/**
 * Appearance controls (theme + background of the drawing, or of the page when the open tab is not a drawing) rendered inside the hamburger menu.
 * The menu is injected imperatively by useNativeSketchiziMenu, which leaves an empty
 * `[data-sketchizi-appearance-slot]` element; this component portals into it whenever it exists.
 */
export default function HamburgerAppearanceBlock({ themeMode, setThemeMode, isDarkTheme, canvasAppearance = "clean", onCanvasAppearanceChange, api, canEdit = true, isPage = false }) {
  const [slot, setSlot] = useState(null);
  usePagePaint(isDarkTheme);
  const color = useBackgroundColor({ active: Boolean(slot), themeMode, isDarkTheme, canvasAppearance, onCanvasAppearanceChange, api, canEdit, isPage });
  const { pulse, atDefault, disabled } = color;
  // Track the injected slot (the menu mounts and unmounts with Excalidraw's dropdown).
  useEffect(() => {
    let frame = 0;
    const find = () => { frame = 0; const next = document.querySelector(SLOT_SELECTOR); setSlot((current) => (current === next ? current : next)); };
    const observer = new MutationObserver(() => { if (!frame) frame = requestAnimationFrame(find); });
    observer.observe(document.body, { childList: true, subtree: true });
    find();
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);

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
            <button type="button" className="ska-reset is-active" disabled={disabled} title={isPage ? "Use the normal background" : "Use the theme's default canvas colour"} onClick={color.reset}>Reset</button>
          )}
        </span>
      </div>

      <div className="ska-modes" role="group" aria-label="Theme">
        {THEMES.map(([mode, label]) => (
          <button key={mode} type="button" aria-pressed={themeMode === mode} onClick={() => setThemeMode(mode)}><ThemeIcon mode={mode} />{label}</button>
        ))}
      </div>

      <BackgroundSwatches color={color} />
      <TabStylePicker />
    </section>
    <GrammarSwitch />
    </>,
    slot,
  );
}

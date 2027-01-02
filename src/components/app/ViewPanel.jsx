import { useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { CANVAS_PATTERN_OPTIONS, PatternThumb } from "../../features/canvas/canvasPatterns.jsx";
import { useAppearance } from "../../features/navigation/appearanceContext.js";
import { BackgroundSwatches, useBackgroundColor } from "../../features/navigation/appearanceParts.jsx";
import { PanelHead, Segment, SwitchRow } from "./barParts.jsx";

const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];
const PATTERNS = [["blank", "Blank", "No pattern"], ...CANVAS_PATTERN_OPTIONS];
const SHORT = { focus: "Focus", local: "Local", dots: "Dots" }; // one word under each picture; the button keeps its full name
/** Lines that can be seen on a page of this colour. */
const inkOn = (hex) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 > 128 ? "#000" : "#fff";
};

/** What stands behind the drawing, each shown on the page in its own colour. */
function Patterns({ page, gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }) {
  return <>
    <PanelHead>Background</PanelHead>
    <div className="ob-patterns" role="group" aria-label="Canvas patterns" style={{ "--page": page, "--page-ink": inkOn(page) }}>
      {PATTERNS.map(([value, label, description]) => {
        const blank = value === "blank";
        return (
          <button key={value} type="button" className="ob-pattern" aria-pressed={blank ? !gridEnabled : gridEnabled && gridStyle === value} aria-label={`${label}. ${description}`} title={`${label}: ${description.toLowerCase()}`}
            onClick={() => { if (!blank) onGridStyleChange?.(value); if (gridEnabled === blank) onToggleGrid?.(); }}>
            <PatternThumb kind={value} /><span>{SHORT[value] || label}</span>
          </button>
        );
      })}
    </div>
  </>;
}

/** "Snap to grid" is the editor's own grid mode. */
function SnapSwitch({ api }) {
  const [snap, setSnap] = useState(() => { try { return Boolean(api?.getAppState?.()?.gridModeEnabled); } catch { return false; } });
  return <SwitchRow name="Snap to grid" label="Snap to grid" note="Shapes line up with the grid" on={snap} onChange={(next) => {
    setSnap(next);
    try { api?.updateScene?.({ appState: { gridModeEnabled: next }, captureUpdate: CaptureUpdateAction.NEVER }); } catch { /* the canvas is not ready */ }
  }} />;
}

/** Inside "View" of every kind of tab: theme, colour, background, and the switches that this kind has. */
export default function ViewPanel({ patterns = null, children = null }) {
  const look = useAppearance() || {};
  const color = useBackgroundColor(look);
  return <>
    <div className="ob-view-theme"><PanelHead>Theme</PanelHead><Segment label="Theme" value={look.themeMode} options={THEMES} onChange={look.setThemeMode} /></div>
    <PanelHead>Page colour{!color.atDefault && <button type="button" className="ob-head-action" disabled={color.disabled} onClick={color.reset}>Reset</button>}</PanelHead>
    <BackgroundSwatches color={color} />
    {patterns && <Patterns page={color.displayColor} {...patterns} />}
    <div className="ob-switches">
      {patterns && <SnapSwitch api={look.api} />}
      {children}
    </div>
  </>;
}

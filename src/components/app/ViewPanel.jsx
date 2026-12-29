import { useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { CANVAS_PATTERN_OPTIONS, PatternThumb } from "../../features/canvas/canvasPatterns.jsx";
import { useAppearance } from "../../features/navigation/appearanceContext.js";
import { BackgroundSwatches, useBackgroundColor } from "../../features/navigation/appearanceParts.jsx";
import { PanelHead, Segment, SwitchRow } from "./barParts.jsx";

const THEMES = [["light", "Light"], ["dark", "Dark"], ["system", "System"]];
const PATTERNS = [["blank", "Blank", "No pattern"], ...CANVAS_PATTERN_OPTIONS];

/** What stands behind the drawing. */
function Patterns({ gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }) {
  return <>
    <PanelHead>Background</PanelHead>
    <div className="ob-patterns" role="group" aria-label="Canvas patterns">
      {PATTERNS.map(([value, label, description]) => {
        const blank = value === "blank";
        return (
          <button key={value} type="button" className="ob-pattern" aria-pressed={blank ? !gridEnabled : gridEnabled && gridStyle === value} aria-label={`${label}. ${description}`} title={description}
            onClick={() => { if (!blank) onGridStyleChange?.(value); if (gridEnabled === blank) onToggleGrid?.(); }}>
            <PatternThumb kind={value} size={56} /><span>{label}</span>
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

/** Inside "View" of every kind of tab (`of` names what is in it): theme, colour, background, and the switches that this kind has. */
export default function ViewPanel({ close, patterns = null, map = null, onFocus = null, of = "drawing", children = null }) {
  const look = useAppearance() || {};
  const color = useBackgroundColor(look);
  return <>
    <PanelHead>Theme</PanelHead>
    <Segment label="Theme" value={look.themeMode} options={THEMES} onChange={look.setThemeMode} />
    <PanelHead>Page colour{!color.atDefault && <button type="button" className="ob-head-action" disabled={color.disabled} onClick={color.reset}>Reset</button>}</PanelHead>
    <BackgroundSwatches color={color} />
    {patterns && <Patterns {...patterns} />}
    <div className="ob-switches">
      {patterns && <SnapSwitch api={look.api} />}
      {map && <SwitchRow name="Map" label="Map" note="A small overview in the corner" on={map.on} onChange={map.toggle} />}
      {children}
      {onFocus && <SwitchRow name="Focus mode" label="Focus mode" note={`Hides everything but the ${of}`} on={false} onChange={() => { close(); onFocus(); }} />}
    </div>
  </>;
}

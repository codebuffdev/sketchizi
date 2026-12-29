import { useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { CANVAS_PATTERN_OPTIONS, PatternThumb } from "../../features/canvas/canvasPatterns.jsx";

/** The background pattern of the canvas and "Snap to grid", which is Excalidraw's own grid mode. */
export default function CanvasStyleChoices({ canvasApi, gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }) {
  const [snap, setSnap] = useState(() => { try { return Boolean(canvasApi?.getAppState?.()?.gridModeEnabled); } catch { return false; } });
  const toggleSnap = () => {
    setSnap(!snap);
    try { canvasApi?.updateScene?.({ appState: { gridModeEnabled: !snap }, captureUpdate: CaptureUpdateAction.NEVER }); } catch { /* Canvas not ready. */ }
  };
  return (
    <>
      <h4 className="csp-title">Canvas background</h4>
      <div className="csp-pattern-grid" role="group" aria-label="Canvas patterns">
        {[["blank", "Blank", "No pattern"], ...CANVAS_PATTERN_OPTIONS].map(([value, label, description]) => {
          const blank = value === "blank";
          const active = blank ? !gridEnabled : gridEnabled && gridStyle === value;
          return (
            <button
              key={value} type="button" className={`csp-pattern-card${active ? " is-active" : ""}`} aria-pressed={active} aria-label={`${label}. ${description}`} title={description}
              onClick={() => {
                if (!blank) onGridStyleChange?.(value);
                if (gridEnabled === blank) onToggleGrid?.();
              }}
            >
              <PatternThumb kind={value} size={56} />
              <span className="csp-pattern-name">{label}</span>
            </button>
          );
        })}
      </div>
      <button type="button" role="switch" aria-checked={snap} className={`csp-row${snap ? " is-on" : ""}`} onClick={toggleSnap}>
        <span className="csp-row-label">Snap to grid<small>Shows grid lines that shapes line up with</small></span>
        <span className="csp-switch" aria-hidden="true" />
      </button>
    </>
  );
}

import { useEffect, useState } from "react";
import CanvasStyleChoices from "./CanvasStyleChoices.jsx";
import MapDock from "./MapDock.jsx";
import { BarIcon, BarPopover } from "./barParts.jsx";

const historyButton = (name) => document.querySelector(`[data-testid="button-${name}"]`);

/** Zoom, and whether there is something to undo: the editor tells it only through its own (hidden) buttons. */
function useCanvasView(api) {
  const [view, setView] = useState({ percent: 100, undo: false, redo: false });
  useEffect(() => {
    if (!api?.onChange) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      const zoom = Number(api.getAppState?.()?.zoom?.value) || 1;
      const next = { percent: Math.round(zoom * 100), undo: historyButton("undo")?.disabled === false, redo: historyButton("redo")?.disabled === false };
      setView((now) => (now.percent === next.percent && now.undo === next.undo && now.redo === next.redo ? now : next));
    };
    // The buttons are drawn after the change that enables them.
    const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = requestAnimationFrame(read); }); };
    later();
    const off = api.onChange(later);
    return () => { cancelAnimationFrame(frame); if (typeof off === "function") off(); };
  }, [api]);
  return view;
}

/** Bottom left on a computer: undo, zoom, the map and how the canvas looks. */
export default function ViewBar({ api, commands, mapProps, canEdit, gridEnabled, gridStyle, onGridStyleChange, onToggleGrid, onOpenLayers, onToggleFocus, onBeforeOpen }) {
  const { percent, undo, redo } = useCanvasView(api);
  const run = (id) => commands.find((command) => command.id === id)?.execute?.();
  const icon = (label, name, onClick, disabled) => (
    <button type="button" className="ob-button ob-icon" aria-label={label} title={label} disabled={disabled} onClick={onClick}><BarIcon name={name} /></button>
  );
  return (
    <div className="ob-view-bar" role="toolbar" aria-label="View">
      {canEdit && <>
        {icon("Undo (Ctrl+Z)", "undo", () => historyButton("undo")?.click(), !undo)}
        {icon("Redo (Ctrl+Y)", "redo", () => historyButton("redo")?.click(), !redo)}
        <i aria-hidden="true" />
      </>}
      {icon("Zoom out", "minus", () => run("view.zoom-out"))}
      <button type="button" className="ob-button ob-zoom desktop-app-zoom-control" aria-label="Reset zoom to 100%" title="Back to 100% (Ctrl+0)" onClick={() => run("view.reset-zoom")}>{percent}%</button>
      {icon("Zoom in", "plus", () => run("view.zoom-in"))}
      {icon("Fit drawing to window", "fit", () => run("view.fit-canvas"))}
      <MapDock {...mapProps} />
      <i aria-hidden="true" />
      <BarPopover name="view" label="View options" panelLabel="Canvas style" panelClassName="ob-view-panel csp" onOpen={onBeforeOpen} button={<><BarIcon name="view" /><span>View</span></>}>
        {(close) => <>
          <CanvasStyleChoices canvasApi={api} gridEnabled={gridEnabled} gridStyle={gridStyle} onGridStyleChange={onGridStyleChange} onToggleGrid={onToggleGrid} />
          <div className="ob-rows">
            {canEdit && <button type="button" onClick={() => { close(); onOpenLayers(); }}><BarIcon name="layers" /><span>Layers</span></button>}
            <button type="button" aria-label="Focus Mode" onClick={() => { close(); onToggleFocus(); }}><BarIcon name="focus" /><span>Focus mode</span></button>
          </div>
        </>}
      </BarPopover>
    </div>
  );
}

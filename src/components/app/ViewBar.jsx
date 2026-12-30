import { useEffect, useState } from "react";
import MapDock from "./MapDock.jsx";
import ViewPanel from "./ViewPanel.jsx";
import { BarIcon, BarPopover } from "./barParts.jsx";

const historyButton = (name) => document.querySelector(`[data-testid="button-${name}"]`);

export const runHistory = (name) => historyButton(name)?.click();

/** Zoom, and whether there is something to undo: the editor tells it only through its own (hidden) buttons. */
export function useCanvasView(api) {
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

/**
 * Bottom left on a computer, the same in every kind of tab that is drawn in: undo, zoom, and View with everything about
 * how it looks. `undo` / `redo` are functions, or null when there is nothing to undo.
 */
export function FrameViewBar({ canEdit = true, onUndo, onRedo, percent, onZoomOut, onZoomIn, onResetZoom, onFit, onBeforeOpen, panel }) {
  const icon = (label, name, onClick, disabled, title = label) => (
    <button type="button" className="ob-button ob-icon" aria-label={label} title={title} disabled={disabled} onClick={onClick}><BarIcon name={name} size={20} /></button>
  );
  return (
    <div className="ob-view-bar" role="toolbar" aria-label="View">
      {canEdit && <>
        {icon("Undo", "undo", onUndo, !onUndo, "Undo (Ctrl+Z)")}
        {icon("Redo", "redo", onRedo, !onRedo, "Redo (Ctrl+Y)")}
        <i aria-hidden="true" />
      </>}
      {icon("Zoom out", "minus", onZoomOut, !onZoomOut)}
      <button type="button" className="ob-button ob-zoom desktop-app-zoom-control" aria-label="Reset zoom to 100%" title="Back to 100% (Ctrl+0)" onClick={onResetZoom}>{percent}%</button>
      {icon("Zoom in", "plus", onZoomIn, !onZoomIn)}
      {icon("Fit drawing to window", "fit", onFit)}
      <i aria-hidden="true" />
      <BarPopover name="view" label="View options" panelLabel="View" panelClassName="ob-view-panel" onOpen={onBeforeOpen} button={<><BarIcon name="view" /><span>View</span></>}>
        {panel}
      </BarPopover>
    </div>
  );
}

/** The view bar of a canvas. */
export default function ViewBar({ api, commands, mapProps, canEdit, gridEnabled, gridStyle, onGridStyleChange, onToggleGrid, onToggleFocus, onBeforeOpen }) {
  const { percent, undo, redo } = useCanvasView(api);
  const run = (id) => () => commands.find((command) => command.id === id)?.execute?.();
  return <>
    <FrameViewBar
      canEdit={canEdit} percent={percent} onBeforeOpen={onBeforeOpen}
      onUndo={undo ? () => historyButton("undo")?.click() : null} onRedo={redo ? () => historyButton("redo")?.click() : null}
      onZoomOut={run("view.zoom-out")} onZoomIn={run("view.zoom-in")} onResetZoom={run("view.reset-zoom")} onFit={run("view.fit-canvas")}
      panel={(close) => <ViewPanel close={close} patterns={{ gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }} map={{ on: mapProps.pinned, toggle: mapProps.onTogglePinned }} onFocus={onToggleFocus} />}
    />
    <MapDock {...mapProps} corner />
  </>;
}

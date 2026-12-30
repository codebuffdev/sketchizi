import { useEffect, useState } from "react";
import MapDock from "./MapDock.jsx";
import ViewPanel from "./ViewPanel.jsx";
import { BarButton, BarIcon, BarPopover } from "./barParts.jsx";
import { keysText, redoCombo } from "../../features/commands/keyNames.js";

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
 * Bottom left on a computer, the same in every kind of tab that is drawn in: undo, how large it is drawn, what is around
 * it (the map, nothing at all), and View with everything about how it looks. Zooming itself is Ctrl with the wheel or with
 * + and -. `undo` / `redo` are functions, or null when there is nothing to undo; `map` only where there is a map.
 */
export function FrameViewBar({ canEdit = true, onUndo, onRedo, percent, onResetZoom, onFit, map = null, onFocus, focused = false, onBeforeOpen, panel }) {
  return (
    <div className="ob-view-bar" role="toolbar" aria-label="View">
      {canEdit && <span className="ob-history">
        <BarButton label="Undo" icon="undo" title={`Undo (${keysText("Ctrl+Z")})`} disabled={!onUndo} onClick={onUndo} />
        <BarButton label="Redo" icon="redo" title={`Redo (${keysText(redoCombo())})`} disabled={!onRedo} onClick={onRedo} />
        <i aria-hidden="true" />
      </span>}
      <button type="button" className="ob-button ob-zoom desktop-app-zoom-control" aria-label="Reset zoom to 100%" title={`Back to 100% (${keysText("Ctrl+0")}). Zoom with ${keysText("Ctrl")} and the wheel`} onClick={onResetZoom}>{percent}%</button>
      <i aria-hidden="true" />
      <BarButton label="Fit drawing to window" icon="fit" onClick={onFit} />
      {map && <BarButton label="Map" icon="map" title="Map: a small overview in the corner (M)" aria-pressed={Boolean(map.on)} onClick={map.toggle} />}
      {onFocus && <BarButton label="Focus mode" icon="focus" title={`Focus mode: hides everything but the drawing (${keysText("Alt+Z")})`} aria-pressed={focused} onClick={onFocus} />}
      <i aria-hidden="true" />
      <BarPopover name="view" label="View options" title="View: how it looks" panelLabel="View" panelClassName="ob-view-panel" onOpen={onBeforeOpen} button={<BarIcon name="view" />}>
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
      onResetZoom={run("view.reset-zoom")} onFit={run("view.fit-canvas")}
      map={{ on: mapProps.pinned, toggle: mapProps.onTogglePinned }} onFocus={onToggleFocus}
      panel={() => <ViewPanel patterns={{ gridEnabled, gridStyle, onGridStyleChange, onToggleGrid }} />}
    />
    <MapDock {...mapProps} corner />
  </>;
}

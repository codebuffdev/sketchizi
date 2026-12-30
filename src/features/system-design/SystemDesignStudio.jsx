import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import BottomBar from "./BottomBar.jsx";
import PhoneBoard from "./PhoneBoard.jsx";
import StartScreen from "./StartScreen.jsx";
import SystemDesignNodeOverlay from "./SystemDesignNodeOverlay.jsx";
import ContextualInspectorDrawer from "./ContextualInspectorDrawer.jsx";
import { readGraph, infraGraph, isSystemDesignEdge } from "./sceneModel.js";
import { simulateTraffic } from "./trafficSimulator.js";
import { deriveArchitectureDiagnostic } from "./architectureDiagnostics.js";
import { useOneBar } from "../hud/useOneBar.js";
import { useRaisedDock } from "../../components/app/BoardDock.jsx";
import "./systemDesign.css";

/**
 * Thin integration boundary mounted by App.jsx inside the canvas region.
 * App.jsx still passes saveStatus/canvasTabs/onSelectTab/onCreateTab from the first iteration. They are intentionally
 * ignored: Sketchizi's own header already renders documents and save status, so the studio no longer duplicates them.
 */
export default function SystemDesignStudio({ workspace, isDarkTheme, onOpenIconLibrary }) {
  const { store, enabled, simulate, loadRps, actions, canEdit, inspectorOpen, setInspectorOpen } = workspace;
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const rootRef = useRef(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const oneBar = useOneBar();
  const [barRef, raised] = useRaisedDock(oneBar && enabled);
  const [toast, setToast] = useState("");
  const [startedTabs, setStartedTabs] = useState([]); // tabs where "Blank" was chosen

  // The snapshot starts out empty while a saved tab is still loading, so the start screen waits a moment before it asks.
  const isEmpty = canEdit && snapshot.revision > 0 && snapshot.elements.length === 0;
  const [offerStart, setOfferStart] = useState(false);
  useEffect(() => {
    if (!isEmpty) { setOfferStart(false); return undefined; }
    const timer = window.setTimeout(() => setOfferStart(true), 250);
    return () => window.clearTimeout(timer);
  }, [isEmpty, workspace.activeTabId]);
  const showStart = offerStart && isEmpty && !startedTabs.includes(workspace.activeTabId);

  const getHost = useCallback(() => rootRef.current?.parentElement?.querySelector(".excalidraw") || null, []);
  const graph = useMemo(() => readGraph(snapshot.elements), [snapshot.elements]);
  // Notes and Sections are drawn on the canvas but are not infrastructure: the simulator, diagnostics and the
  // Compose / Kubernetes export only ever see this infrastructure slice.
  const infra = useMemo(() => infraGraph(graph), [graph]);
  const simulation = useMemo(
    () => simulateTraffic({ nodes: infra.nodes, edges: infra.edges, totalRps: simulate ? loadRps : 0 }),
    [simulate, infra, loadRps],
  );
  const hasManualLoad = infra.nodes.some((node) => Number(node.manualRps) > 0);
  const showTelemetry = simulate || hasManualLoad;
  const diagnostic = useMemo(() => deriveArchitectureDiagnostic(infra.nodes, simulation, infra.edges), [infra, simulation]);

  // Brief, non-blocking hint. Auto-dismisses; never steals focus or blocks the canvas.
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Simulation is opt-in. With nothing on the canvas there is nothing to run, so say what to add instead of
  // flipping to an ON state that would just show RPS 0.
  const hasNodes = infra.nodes.length > 0;
  const onSimulateChange = useCallback((next) => {
    if (next && !hasNodes) { setToast("Add a part first, or pick a starter."); return; }
    workspace.setSimulate(next);
  }, [hasNodes, workspace]);

  // Deleting the last node while running would leave a lit-up button over an empty canvas.
  useEffect(() => { if (simulate && !hasNodes) workspace.setSimulate(false); }, [simulate, hasNodes, workspace]);

  // Keep the overlay aligned with the Excalidraw host even if the region is resized or offset.
  useLayoutEffect(() => {
    const host = getHost();
    const root = rootRef.current;
    if (!host || !root) return;
    const h = host.getBoundingClientRect();
    const r = root.getBoundingClientRect();
    const next = { x: Math.round(h.left - r.left), y: Math.round(h.top - r.top) };
    setOffset((current) => (current.x === next.x && current.y === next.y ? current : next));
  }, [getHost, snapshot.revision, enabled]);

  // While the studio is open, re-theme Excalidraw's selection accents. Native drawing and contextual toolbars remain untouched.
  useLayoutEffect(() => {
    if (!enabled) return undefined;
    const region = rootRef.current?.parentElement;
    region?.classList.add("sd-active");
    return () => { region?.classList.remove("sd-active"); };
  }, [enabled]);

  // On a phone the traffic strip is at the top, one line or several; what hangs below it follows its real height.
  const stripShown = enabled && !showStart && showTelemetry;
  useLayoutEffect(() => {
    const root = rootRef.current;
    const strip = root?.querySelector(".sd-test");
    if (!stripShown || !strip) return undefined;
    const observer = new ResizeObserver(() => root.style.setProperty("--sd-strip-h", `${strip.offsetHeight + 8}px`));
    observer.observe(strip);
    return () => { observer.disconnect(); root.style.removeProperty("--sd-strip-h"); };
  }, [stripShown]);

  const selection = useMemo(() => {
    if (snapshot.selectedIds.length !== 1) return null;
    const id = snapshot.selectedIds[0];
    const node = graph.nodes.find((n) => n.id === id);
    if (node) return { kind: "node", item: node };
    const edge = graph.edges.find((e) => e.id === id);
    const selectedElement = snapshot.elements.find((element) => element.id === id);
    return edge && isSystemDesignEdge(selectedElement) ? { kind: "edge", item: edge } : null;
  }, [snapshot.selectedIds, graph]);

  // No part or line selected, nothing to set: the panel closes, and stays closed until Settings is pressed again.
  const nothingSelected = !selection;
  useEffect(() => { if (enabled && inspectorOpen && nothingSelected) setInspectorOpen(false); }, [enabled, inspectorOpen, nothingSelected, setInspectorOpen]);

  if (!enabled) return <div ref={rootRef} hidden />;

  return (
    <div ref={rootRef} className={`sd-root${isDarkTheme ? " is-dark" : ""}${raised ? " is-raised" : ""}`} data-testid="system-design-studio">
      <SystemDesignNodeOverlay graph={graph} simulation={simulation} simulate={showTelemetry} snapshot={snapshot}
        offset={offset} getHost={getHost} actions={actions} canEdit={canEdit} onOpenIconLibrary={onOpenIconLibrary} />
      {showStart && <StartScreen cards onBlank={() => setStartedTabs((tabs) => [...tabs, workspace.activeTabId])} onLoadBlueprint={(id) => actions.loadBlueprint(id, { upright: !oneBar })} />}
      {(canEdit || !showStart) && <BottomBar phone={!oneBar} barRef={barRef} partsOnly={showStart} simulate={simulate} onSimulateChange={onSimulateChange}
        loadRps={loadRps} onLoadChange={workspace.setLoadRps} onLoadBlueprint={actions.loadBlueprint} canEdit={canEdit}
        nodes={infra.nodes} edges={infra.edges} diagnostic={showTelemetry ? diagnostic : null} onFix={actions.applyPatches}
        onAddPart={actions.addNode} onMoreParts={onOpenIconLibrary} />}
      {!oneBar && <PhoneBoard canEdit={canEdit} partsOnly={showStart} nodes={infra.nodes} edges={infra.edges} simulate={simulate} simulation={simulation} showTelemetry={showTelemetry}
        onSimulateChange={onSimulateChange} onAddPart={actions.addNode} onMoreParts={onOpenIconLibrary} onLoadBlueprint={(id) => actions.loadBlueprint(id, { upright: true })} onPick={(node) => actions.showNode(node.id)} />}
      {toast && <div className="sd-toast" role="status" aria-live="polite">{toast}</div>}
      <ContextualInspectorDrawer selection={selection} simulation={simulation} simulate={simulate} actions={actions} canEdit={canEdit}
        hasUpstreamConnections={selection?.kind === "node" && graph.edges.some((edge) => edge.to === selection.item.id)}
        open={inspectorOpen} onOpenIconLibrary={onOpenIconLibrary}
        onOpenInspector={() => setInspectorOpen(true)} onClose={() => setInspectorOpen(false)} />
    </div>
  );
}

import { useEffect, useState, useMemo } from "react";
import {
  computeElementBounds,
  getElementMeasurement,
  isLinearElementType,
} from "../../features/canvas/elementMeasurement";
import { getSelectedShapeBounds } from "./ShapeMeasurements";

export default function TextSizeIndicator({
  apiRef,
  canvasRootRef,
  selectedElements = [],
  canvasRevision = 0,
}) {
  const [tick, setTick] = useState(0);
  const apiForEffect = apiRef?.current;

  // Follow the element while the user drags, resizes or pans. The canvas deliberately does not publish a new
  // canvasRevision for every pointer sample of a gesture, so this layer keeps its own once-per-frame tick.
  // Plain hovering (no button held) moves nothing, so it never re-renders this layer.
  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root) return undefined;

    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setTick((t) => (t + 1) % 1000);
      });
    };

    const handlePointerMove = (event) => { if (event.buttons) schedule(); };
    const handleWheel = () => schedule();
    // The gesture's final geometry lands on / just after pointer-up, with no further pointermove to trigger a tick, so the
    // badge kept showing the size from the last move sample until something else re-rendered. Re-sync a few times after release.
    const timers = [];
    const settle = () => {
      schedule();
      timers.push(window.setTimeout(schedule, 50), window.setTimeout(schedule, 200));
    };
    // Follow the canvas's own change stream too (resize handles, keyboard nudges, undo/redo, numeric edits).
    const unsubscribe = apiForEffect?.onChange?.((_elements, appState) => {
      if (!appState) return;
      const ids = appState.selectedElementIds || {};
      if (Object.keys(ids).some((id) => ids[id]) || appState.newElement || appState.editingLinearElement) schedule();
    });

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", settle, true);
    window.addEventListener("pointercancel", settle, true);
    window.addEventListener("keyup", schedule, true);
    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      timers.forEach((id) => window.clearTimeout(id));
      if (typeof unsubscribe === "function") unsubscribe();
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", settle, true);
      window.removeEventListener("pointercancel", settle, true);
      window.removeEventListener("keyup", schedule, true);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("resize", schedule);
    };
  }, [canvasRootRef, apiForEffect]);

  const indicators = useMemo(() => {
    const api = apiRef?.current;
    const root = canvasRootRef?.current;
    if (!api || !root) return [];

    const appState = api.getAppState?.() || {};
    const sceneElements = api.getSceneElements?.() || [];
    if (appState.selectedElementsAreBeingDragged) return []; // moving it does not change its size
    const zoom = Math.max(0.01, Number(appState.zoom?.value ?? appState.zoom) || 1);

    // Identify selected element IDs from appState or selectedElements prop
    const selectedIds = new Set(
      Object.entries(appState.selectedElementIds || {})
        .filter(([, isSelected]) => isSelected)
        .map(([id]) => id)
    );

    if (selectedIds.size === 0 && Array.isArray(selectedElements)) {
      for (const el of selectedElements) {
        if (el?.id) selectedIds.add(el.id);
      }
    }

    // Collect elements to indicate: text elements show px font size;
    // linear elements (line/arrow) show length in cm; other shapes show W × H px dimensions
    const elementsToIndicate = [];
    const byId = new Map(sceneElements.map((el) => [el.id, el]));
    const addedIds = new Set();

    // The text box open in the editor shows only the editor's own border, no badge.
    const editingId = appState.editingTextElement?.id ?? null;
    const pushUnique = (element) => {
      if (!element || element.isDeleted || element.deleted || addedIds.has(element.id) || element.id === editingId || element.customData?.sketchiziSystemDesign) return;
      addedIds.add(element.id);
      elementsToIndicate.push(element);
    };

    for (const id of selectedIds) {
      const el = byId.get(id);
      if (!el || el.isDeleted || el.deleted) continue;

      if (el.type === "text") {
        pushUnique(el);
      } else if (Array.isArray(el.boundElements) && el.boundElements.length > 0) {
        let hasBoundText = false;
        for (const bound of el.boundElements) {
          if (bound?.type === "text" && bound.id) {
            const boundEl = byId.get(bound.id);
            if (boundEl && !boundEl.isDeleted && !boundEl.deleted) {
              pushUnique(boundEl);
              hasBoundText = true;
            }
          }
        }
        if (!hasBoundText) {
          pushUnique(el);
        }
      } else {
        pushUnique(el);
      }
    }

    // A plain shape has its size in cm beside it (ShapeMeasurements), not a second one in px.
    const shapeBounds = getSelectedShapeBounds([...selectedIds].map((id) => byId.get(id)).filter(Boolean));
    if (shapeBounds && Math.abs(shapeBounds.angle) <= 0.001 && elementsToIndicate.length === 1 && elementsToIndicate[0].id === shapeBounds.shape.id) { elementsToIndicate.length = 0; addedIds.clear(); }

    // The size of one thing is useful; a label under each of many only covers the board.
    if (elementsToIndicate.length > 1) { elementsToIndicate.length = 0; addedIds.clear(); }

    // Include an actively drawn/edited linear element so length in cm updates live while drawing
    const activeLinear = appState.newElement || (appState.editingLinearElement?.elementId ? byId.get(appState.editingLinearElement.elementId) : null);
    if (activeLinear && isLinearElementType(activeLinear.type)) {
      pushUnique(activeLinear);
    }

    if (elementsToIndicate.length === 0) return [];

    const viewport = root.querySelector(".excalidraw") || root;
    const rootRect = root.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    const offsetX = viewportRect.left - rootRect.left;
    const offsetY = viewportRect.top - rootRect.top;

    const sceneCoordsToViewportCoords = api.sceneCoordsToViewportCoords;

    return elementsToIndicate.map((element) => {
      const isText = element.type === "text";
      const fontSize = Number(element.fontSize) || 20;
      const { bottomCenterX, bottomY } = computeElementBounds(element);
      const measurement = getElementMeasurement(element);

      let screenX = 0;
      let screenY = 0;

      if (typeof sceneCoordsToViewportCoords === "function") {
        const pt = sceneCoordsToViewportCoords({
          sceneX: bottomCenterX,
          sceneY: bottomY,
        });
        screenX = pt.x + offsetX;
        screenY = pt.y + offsetY;
      } else {
        const scrollX = Number(appState.scrollX) || 0;
        const scrollY = Number(appState.scrollY) || 0;
        screenX = (bottomCenterX + scrollX) * zoom + offsetX;
        screenY = (bottomY + scrollY) * zoom + offsetY;
      }

      return {
        id: element.id,
        kind: measurement.kind,
        isText,
        fontSize: Math.round(fontSize),
        left: screenX,
        top: screenY + 8, // slight offset beneath the bottom selection handle
        width: measurement.width,
        height: measurement.height,
        label: measurement.label,
        title: measurement.title,
      };
    });
  }, [apiRef, canvasRootRef, selectedElements, canvasRevision, tick]);

  if (indicators.length === 0) return null;

  return (
    <div className="sketchizi-text-size-layer" aria-hidden="true" data-canvas-churn="">
      {indicators.map((ind) => (
        <div
          key={ind.id}
          className="sketchizi-text-size-indicator"
          data-measurement-kind={ind.kind}
          style={{
            left: `${ind.left}px`,
            top: `${ind.top}px`,
          }}
          title={ind.title}
        >
          {ind.isText ? (
            <>{ind.fontSize}px</>
          ) : (
            ind.label
          )}
        </div>
      ))}
    </div>
  );
}

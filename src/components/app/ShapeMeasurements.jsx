import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import "./ShapeMeasurements.css";
import { isLearned, markLearned, wantsHint } from "../../features/canvas/writeHint.js";
import { getLiveSelectedElements, getDisplayedCanvasBackground } from "../../features/canvas/liveSelection.js";


const CM_PER_CSS_PX = 2.54 / 96;
const formatCm = (value) => `${(Math.abs(value) * CM_PER_CSS_PX).toFixed(2)} cm`;

// System Design nodes and connectors are architecture objects, not drawn shapes: a "5.29 cm x 2.22 cm" ruler on them is
// noise. They carry this marker in customData (see features/system-design/sceneModel.js CUSTOM_KEY).
const isSystemDesignElement = (element) => Boolean(element?.customData?.sketchiziSystemDesign);

// Measurements use scene coordinates; zoom and scroll only position the labels.
export function getSelectedShapeBounds(elements) {
  if ((elements || []).some((element) => element && !element.isDeleted && isSystemDesignElement(element))) return null;
  const shapes = (elements || []).filter((element) =>
    element && !element.isDeleted && !element.deleted &&
    !["text", "image", "freedraw", "arrow", "line"].includes(element.type) &&
    Number.isFinite(element.x) && Number.isFinite(element.y) &&
    Number.isFinite(element.width) && Number.isFinite(element.height));
  if (shapes.length !== 1) return null;
  const shape = shapes[0];
  const width = Math.abs(shape.width);
  const height = Math.abs(shape.height);
  if (width < 1 || height < 1) return null;
  const left = shape.x + Math.min(0, shape.width);
  const top = shape.y + Math.min(0, shape.height);
  return { left, top, width, height, angle: shape.angle || 0, type: shape.type, shape };
}

const LABEL = { width: 72, height: 28 }; // px, with a little air
/** Where along an edge (0 to 1) a label covers no arrow or line. `at(part)` is the middle of the label on screen; `lines` are on screen too. */
export function freeSpot(at, lines) {
  const covered = ({ x, y }) => lines.some((points) => points.some(([x2, y2], index) => {
    const [x1, y1] = points[Math.max(0, index - 1)], steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
    for (let n = 0; n <= steps; n += 1) if (Math.abs(x1 + (x2 - x1) * n / steps - x) < LABEL.width / 2 && Math.abs(y1 + (y2 - y1) * n / steps - y) < LABEL.height / 2) return true;
    return false;
  }));
  return [0.5, 0.15, 0.85, -0.2, 1.2].find((part) => !covered(at(part))) ?? 0.5;
}

// With a transparent scene background the colour on screen is whatever the canvas root (or an ancestor) paints.
function paintedBackgroundOf(node) {
  for (let el = node; el && el.nodeType === 1; el = el.parentElement) {
    const color = getComputedStyle(el).backgroundColor;
    if (color && color !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(color)) return color;
  }
  return null;
}

export default function ShapeMeasurements({ apiRef, selectedElements, canvasRevision, viewModeEnabled, canEdit = true, canvasRootRef, isDarkTheme }) {
  // Geometry comes from the live scene, not the `selectedElements` snapshot: that snapshot is refreshed by a
  // coalesced pipeline and can lag behind a moved / resized shape, which left the labels stranded beside it.
  // `selectedElements` and `canvasRevision` are only the re-render triggers.
  const api = apiRef?.current;
  // SketchiziCanvas pauses its own re-renders while the pointer is down (to keep freehand ink fast), so during a
  // drag / resize nothing would move these labels. Follow Excalidraw's change stream directly instead: one
  // state tick per animation frame, and only while a single shape is selected.
  const [liveTick, setLiveTick] = useState(0);
  useEffect(() => {
    if (!api?.onChange) return undefined;
    let frame = 0;
    const unsubscribe = api.onChange((_elements, appState) => {
      if (frame || !appState || appState.newElement?.type === "freedraw") return;
      const ids = appState.selectedElementIds || {};
      if (!Object.keys(ids).some((id) => ids[id])) return;
      frame = requestAnimationFrame(() => { frame = 0; setLiveTick((tick) => tick + 1); });
    });
    return () => { unsubscribe?.(); if (frame) cancelAnimationFrame(frame); };
  }, [api]);
  const bounds = useMemo(
    () => getSelectedShapeBounds(getLiveSelectedElements(api, selectedElements)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, selectedElements, canvasRevision, liveTick],
  );
  const hinting = Boolean(canEdit && !viewModeEnabled && bounds && !isLearned() && wantsHint(bounds.shape, 1) && getLiveSelectedElements(api, selectedElements).length === 1);
  useEffect(() => {
    if (!hinting) return undefined;
    const onKey = (event) => { if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target?.closest?.("input, textarea, button, [contenteditable='true']")) markLearned(); };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [hinting]);
  if (viewModeEnabled || !bounds || Math.abs(bounds.angle) > 0.001) return null;
  const state = api?.getAppState?.();
  if (!state || state.selectedElementsAreBeingDragged) return null; // moving it does not change its size
  const zoom = typeof state.zoom === "number" ? state.zoom : state.zoom?.value ?? 1;
  const scrollX = state.scrollX ?? 0;
  const scrollY = state.scrollY ?? 0;
  const offsetLeft = state.offsetLeft ?? 0;
  const offsetTop = state.offsetTop ?? 0;
  const rootRect = canvasRootRef?.current?.getBoundingClientRect?.();
  if (!rootRect) return null;
  const x = (bounds.left + scrollX) * zoom + offsetLeft;
  const y = (bounds.top + scrollY) * zoom + offsetTop;
  const width = bounds.width * zoom;
  const height = bounds.height * zoom;
  if (![x, y, width, height].every(Number.isFinite)) return null;
  const isEllipse = bounds.type === "ellipse";
  const radiusX = bounds.width / 2;
  const radiusY = bounds.height / 2;
  const lines = isEllipse ? [] : (api.getSceneElements?.() || []).filter((element) => (element.type === "arrow" || element.type === "line") && element.points?.length > 1)
    .map((element) => element.points.map(([px, py]) => [(element.x + px + scrollX) * zoom + offsetLeft, (element.y + py + scrollY) * zoom + offsetTop]));
  const widthAt = (part) => ({ x: x + width / 2 + width * (part - 0.5), y: y + height + 21 });
  const heightAt = (part) => ({ x: x + width + 13 + LABEL.width / 2, y: y + height / 2 + height * (part - 0.5) });
  // A true circle has one radius; an ellipse has two semi-axes.
  const isCircle = isEllipse && Math.abs(bounds.width - bounds.height) <= 0.01 * Math.max(bounds.width, bounds.height);
  return createPortal(
    <div className="sk-shape-measurements" aria-hidden="true" data-canvas-churn="" style={{ "--sk-measure-canvas-bg": getDisplayedCanvasBackground(state) || paintedBackgroundOf(canvasRootRef?.current) || (isDarkTheme ? "#121212" : "#ffffff") }}>
      {hinting && !state.editingTextElement && !state.newElement && !state.resizingElement && wantsHint(bounds.shape, zoom) && matchMedia("(hover: hover)").matches
        && <span className="sk-write-hint" style={{ left: x + width / 2, top: y + height * (isEllipse ? 0.68 : 0.5) }}><kbd>Enter</kbd> to write</span>}
      {isEllipse ? (
        <>
          <svg className="sk-shape-radius-guide" style={{ left: x, top: y, width, height }}
            viewBox={`0 0 ${bounds.width} ${bounds.height}`} preserveAspectRatio="none" aria-hidden="true">
            <line x1={radiusX} y1={radiusY} x2={bounds.width} y2={radiusY} />
            {!isCircle && <line x1={radiusX} y1={radiusY} x2={radiusX} y2="0" />}
            <circle cx={radiusX} cy={radiusY} r={Math.min(3 / zoom, 4)} />
          </svg>
          <span className="sk-shape-measurement sk-shape-radius-label"
            style={{ left: x + width * 0.75, top: y + height / 2 - 17 }}>
            {isCircle ? `r = ${formatCm(radiusX)}` : `rx = ${formatCm(radiusX)}`}
          </span>
          {!isCircle && <span className="sk-shape-measurement sk-shape-radius-label"
            style={{ left: x + width / 2 + 20, top: y + height / 4 }}>
            {`ry = ${formatCm(radiusY)}`}
          </span>}
        </>
      ) : (
        <>
          <span className="sk-shape-measurement sk-shape-measurement-width" style={{ left: widthAt(freeSpot(widthAt, lines)).x, top: y + height + 21 }}>{formatCm(bounds.width)}</span>
          <span className="sk-shape-measurement sk-shape-measurement-height"
            style={{ left: x + width + 13, top: heightAt(freeSpot(heightAt, lines)).y }}>{formatCm(bounds.height)}</span>
        </>
      )}
    </div>,
    document.body
  );
}

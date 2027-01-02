import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  absolutePointsToPatch,
  curveBend,
  getAbsolutePoints,
  getSegmentMidpoints,
  insertVertex,
  moveVertex,
  removeVertex,
  softSnapAngle,
} from "../../features/canvas/arrowRouting.js";
import {
  connectorActivity,
  getBindingChanges,
  getConnectionPorts,
  getShapeCornerRadius,
  isConnectableShape,
  isIcon,
  isPicture,
  isIconName,
  outlineCorners,
  outlineLabelIds,
  measureIconNames,
  normalizeBounds,
  readConnectorBindings,
  resolveConnectorEnd,
  resolveConnectorEnds,
  resolveSmartBinding,
  loosen,
  settleSnaps,
  bendTo,
  isOutlineShape,
  middleOf,
  partIds,
  resolvePathTarget,
} from "../../features/canvas/connectorBinding.js";
import { labelPositionOf } from "../../features/canvas/arrowLabel.js";
import { applyLineGeometryStyle } from "../../features/canvas/lineGeometryStyle.js";
import { isPathTarget, nearestOnPath, pathPoints, pointOnPath } from "../../features/canvas/pathTarget.js";
import { rigidShapeKind } from "../../features/canvas/presetShapes.js";
import "./ArrowVertexEditor.css";

const LINEAR_TYPES = new Set(["arrow", "line"]);
// Excalidraw draws no selection box around lines on phones and tablets, so finished shapes get their corners from here.
const isMobileDevice = (api) => Boolean(api?.getEditorInterface?.()?.userAgent?.isMobileDevice);
const RIGID_MIN_SIDE = 8;
const MAX_ANGLE_SHIFT_PX = 6; // releasing the pointer never moves a line end further than this
// updateScene replaces the whole scene: always write back deleted elements too (undo and collaboration need them).
const wholeScene = (api) => api.getSceneElementsIncludingDeleted?.() || api.getSceneElements();

const liveElements = (api) => (api?.getSceneElements?.() || []).filter((el) => el && !el.isDeleted);
const connectableShapes = (elements) => {
  measureIconNames(elements);
  const words = outlineLabelIds(elements);
  const parts = partIds(elements);
  return elements.filter((element) => isConnectableShape(element) && !isIconName(element) && !words.has(element.id) && !parts.has(element.id));
};
const isBypass = (event) => Boolean(event?.altKey || event?.metaKey); // Alt / Cmd: freehand, no magnetism

function getView(api) {
  const state = api?.getAppState?.();
  if (!state) return null;
  return {
    state,
    zoom: Math.max(0.05, Number(state.zoom?.value ?? state.zoom) || 1),
    scrollX: Number(state.scrollX) || 0,
    scrollY: Number(state.scrollY) || 0,
    offsetLeft: Number(state.offsetLeft) || 0,
    offsetTop: Number(state.offsetTop) || 0,
  };
}
const toClient = (view, p) => ({ x: (p.x + view.scrollX) * view.zoom + view.offsetLeft, y: (p.y + view.scrollY) * view.zoom + view.offsetTop });
const toScene = (view, cx, cy) => ({ x: (cx - view.offsetLeft) / view.zoom - view.scrollX, y: (cy - view.offsetTop) / view.zoom - view.scrollY });

const bump = (element, patch) => ({
  ...element,
  ...patch,
  version: (Number(element.version) || 0) + 1,
  versionNonce: Math.floor(Math.random() * 2147483647),
  updated: Date.now(),
});

const boundsOfPoints = (points) => {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

const RIGID_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];
function RigidShapeBox({ box, view, onCornerPointerDown }) {
  const from = toClient(view, box);
  return (
    <>
      <span className="sk-rigid-box" style={{ left: from.x, top: from.y, width: box.width * view.zoom, height: box.height * view.zoom }} />
      {RIGID_CORNERS.map((corner) => (
        <button key={corner.join()} type="button" tabIndex={-1} className="sk-arrow-handle sk-rigid-corner" title="Drag to resize"
          style={{ left: from.x + corner[0] * box.width * view.zoom, top: from.y + corner[1] * box.height * view.zoom }}
          onPointerDown={(event) => onCornerPointerDown(event, corner)} />
      ))}
    </>
  );
}

/** Scales the whole outline from one corner; the opposite corner stays put. One undo step per drag. */
function resizeRigidShape(api, element, box, [right, bottom], downEvent) {
  downEvent.preventDefault();
  downEvent.stopPropagation();
  const { pointerId } = downEvent;
  const start = getAbsolutePoints(element);
  const anchor = { x: box.x + (right ? 0 : box.width), y: box.y + (bottom ? 0 : box.height) };
  let points = null;
  const onMove = (event) => {
    if (event.pointerId !== pointerId) return;
    const view = getView(api);
    if (!view) return;
    const pointer = toScene(view, event.clientX, event.clientY);
    const width = Math.max(RIGID_MIN_SIDE, right ? pointer.x - anchor.x : anchor.x - pointer.x);
    const height = Math.max(RIGID_MIN_SIDE, bottom ? pointer.y - anchor.y : anchor.y - pointer.y);
    points = start.map((point) => ({ x: anchor.x + (point.x - anchor.x) * (width / box.width), y: anchor.y + (point.y - anchor.y) * (height / box.height) }));
    writePoints(api, element.id, points);
  };
  const onEnd = (event) => {
    if (event.pointerId !== pointerId) return;
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onEnd, true);
    window.removeEventListener("pointercancel", onEnd, true);
    if (points) writePoints(api, element.id, points, { capture: CaptureUpdateAction.IMMEDIATELY });
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onEnd, true);
  window.addEventListener("pointercancel", onEnd, true);
}

/** Writes new absolute points (and optional end-binding changes) to one arrow / line - one pipeline for both. */
function writePoints(api, elementId, absolutePoints, { binding = null, extra = null, capture = CaptureUpdateAction.EVENTUALLY } = {}) {
  const scene = wholeScene(api);
  const target = scene.find((el) => el.id === elementId);
  if (!target) return;
  let patch = { ...absolutePointsToPatch(absolutePoints), ...extra };
  const shapeUpdates = new Map();
  if (binding) {
    for (const [which, snap] of Object.entries(binding)) {
      if (!snap && !readConnectorBindings(target)[which]) continue; // nothing to clear
      const changes = getBindingChanges({ ...target, ...patch }, which, snap, scene);
      patch = { ...patch, ...changes.patch };
      changes.shapeUpdates.forEach((value, key) => shapeUpdates.set(key, value));
    }
  }
  api.updateScene({
    elements: scene.map((el) => {
      if (el.id === elementId) return bump(el, patch);
      if (shapeUpdates.has(el.id)) return bump(el, { boundElements: shapeUpdates.get(el.id) });
      return el;
    }),
    captureUpdate: capture,
  });
}

/** Accent outline of the shape a connector end will bind to (zoom-correct, rotation-aware). */
function TargetOutline({ shape, view }) {
  if (isPathTarget(shape)) {
    const points = pathPoints(shape).map((point) => { const { x, y } = toClient(view, point); return `${x},${y}`; }).join(" ");
    return (
      <svg className="sk-arrow-outline" width="100%" height="100%">
        <polyline points={points} fill="none" strokeWidth={Math.max(8, (Number(shape.strokeWidth) || 1) * view.zoom + 6)} strokeLinecap="round" strokeLinejoin="round" style={{ stroke: "color-mix(in srgb, var(--accent-bright) 35%, transparent)" }} />
      </svg>
    );
  }
  const b = normalizeBounds(shape);
  if (!b) return null;
  const c = toClient(view, middleOf(shape));
  // Around an icon Excalidraw marks the picture itself: the same line, not a second one beside it.
  const w = (isIcon(shape) ? shape.width : b.width) * view.zoom;
  const h = (isIcon(shape) ? shape.height : b.height) * view.zoom;
  const deg = ((Number(shape.angle) || 0) * 180) / Math.PI;
  const r = getShapeCornerRadius(shape) * view.zoom;
  const corners = outlineCorners(shape)?.map(({ x, y }) => `${x * view.zoom},${y * view.zoom}`).join(" ");
  // CSS custom properties only resolve inside `style`, not in SVG presentation attributes.
  const draw = ({ fill, stroke, strokeWidth }) => {
    const props = { style: { fill, stroke }, strokeWidth };
    if (corners) return <polygon points={corners} {...props} />;
    if (shape.type === "ellipse") return <ellipse rx={w / 2} ry={h / 2} {...props} />;
    if (shape.type === "diamond") return <polygon points={`0,${-h / 2} ${w / 2},0 0,${h / 2} ${-w / 2},0`} {...props} />;
    return <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={r} ry={r} {...props} />;
  };
  return (
    <svg className="sk-arrow-outline" width="100%" height="100%">
      <g transform={`translate(${c.x} ${c.y}) rotate(${deg})`}>
        {draw({ fill: "none", stroke: "color-mix(in srgb, var(--accent-primary) 25%, transparent)", strokeWidth: 6 })}
        {draw({ fill: "color-mix(in srgb, var(--accent-primary) 5%, transparent)", stroke: "var(--accent-bright)", strokeWidth: 1.5 })}
      </g>
    </svg>
  );
}

/** The editor marks the handle the pointer last passed. It hears nothing of a drag made here and would leave the mark where it was. */
function forgetHover(api) {
  const linear = api?.getAppState?.().selectedLinearElement;
  if (!linear || (!linear.segmentMidPointHoveredCoords && !(linear.hoverPointIndex >= 0))) return;
  api.updateScene({ appState: { selectedLinearElement: { ...linear, segmentMidPointHoveredCoords: null, hoverPointIndex: -1 } }, captureUpdate: CaptureUpdateAction.NEVER });
}

/** A curve drawn from a shape back to the same one, with its bend on the outside, or null. */
function loopOf([a, b], bendOf, shapes, options) {
  for (const side of [1, -1]) {
    const way = [a, bendOf(a, b, { side, least: 48 / options.zoom }), b];
    const { start, end } = resolveConnectorEnds(way, shapes, options);
    if (start && start.shapeId === end?.shapeId) return way;
  }
  return null;
}

/** Excalidraw has attached an elbow arrow wherever it can; the ends it cannot attach (to a line, a cloud ...) are done here. */
function finishElbow(api, element, view, bypass) {
  const scene = liveElements(api);
  let points = getAbsolutePoints(element);
  const snaps = resolveConnectorEnds(points, connectableShapes(scene), { zoom: view.zoom, bypass, excludeIds: [element.id], type: "arrow", scene });
  const binding = {};
  for (const which of ["start", "end"]) {
    const snap = snaps[which];
    if (!snap || !(isPathTarget(snap.shape) || isOutlineShape(snap.shape))) continue;
    points = bendTo(points, which === "start" ? 0 : points.length - 1, snap);
    binding[which] = snap;
  }
  if (Object.keys(binding).length) writePoints(api, element.id, points, { binding, capture: CaptureUpdateAction.NEVER });
}

const BODY_REACH_PX = 14;  // a press this near to a line is one on the line
const VERTEX_REACH_PX = 12;
const BODY_DRAG_PX = 6;    // before the editor starts to move the whole arrow (10)
const KINK_PX = 5;         // a bend this flat was not meant

const labelOf = (element, byId) => (element.boundElements || []).map(({ id }) => byId.get(id)).find((el) => el?.type === "text" && !el.isDeleted) || null;
/** The box of the words on an arrow, in scene coordinates, or null. */
function labelBox(element, byId) {
  const text = element.type === "arrow" ? labelOf(element, byId) : null;
  return text && { text, ...labelPositionOf(element, text, byId), width: text.width, height: text.height };
}
const isIn = (box, point, pad = 0) => Boolean(box) && point.x >= box.x - pad && point.x <= box.x + box.width + pad && point.y >= box.y - pad && point.y <= box.y + box.height + pad;

/**
 * What a drag on an attached arrow takes hold of: its words, one of its points, or a new bend where it was pressed.
 * Null for everything the editor moves itself: a free arrow, several things at once, an elbow.
 */
function gripOf(api, view, point) {
  const { state } = view;
  const ids = Object.keys(state.selectedElementIds || {}).filter((id) => state.selectedElementIds[id]);
  if (ids.length !== 1 || state.activeTool?.type !== "selection" || state.editingTextElement || state.selectedLinearElement?.isEditing) return null;
  const byId = new Map(liveElements(api).map((el) => [el.id, el]));
  const element = byId.get(ids[0]);
  if (!element || !LINEAR_TYPES.has(element.type) || element.locked || element.elbowed || rigidShapeKind(element) || Math.abs(Number(element.angle) || 0) > 1e-6) return null;
  const box = labelBox(element, byId);
  if (isIn(box, point)) return { element, label: { id: box.text.id, dx: point.x - box.x - box.width / 2, dy: point.y - box.y - box.height / 2 } };
  const bound = readConnectorBindings(element);
  if (!bound.start && !bound.end) return null;
  const at = nearestOnPath(element, point, BODY_REACH_PX / view.zoom);
  if (!at) return null;
  const points = getAbsolutePoints(element);
  const near = points.findIndex((p) => Math.hypot(p.x - point.x, p.y - point.y) <= VERTEX_REACH_PX / view.zoom);
  // The one bend of a curve is moved from anywhere on it.
  const index = near >= 0 ? near : element.roundness && points.length === 3 ? 1 : -1;
  if (index >= 0) return { element, index, grab: { x: point.x - points[index].x, y: point.y - points[index].y } };
  return { element, index: at.segment + 1, insert: { segment: at.segment, x: at.x, y: at.y }, grab: { x: point.x - at.x, y: point.y - at.y } };
}

export default function ArrowVertexEditor({ apiRef, canvasRevision, canvasRootRef, canEdit = true, viewModeEnabled = false }) {
  const [, setTick] = useState(0);
  const [hint, setHint] = useState(null); // { shape, ports: [], snapPort }
  const dragRef = useRef(null);
  const drawRef = useRef({ id: null, alt: false, stickyId: null });
  const enabled = canEdit && !viewModeEnabled;
  const rerender = useCallback(() => setTick((n) => n + 1), []);

  /* ---------- drag: vertex handles and "+" midpoint handles ---------- */
  const onWindowMove = useCallback((event) => {
    const drag = dragRef.current;
    const api = apiRef?.current;
    const view = getView(api);
    if (!drag || !api || !view || event.pointerId !== drag.pointerId) return;
    const element = api.getSceneElements().find((el) => el.id === drag.elementId);
    if (!element) return;
    if (drag.label) {
      const pointer = toScene(view, event.clientX, event.clientY);
      const at = nearestOnPath(element, { x: pointer.x - drag.label.dx, y: pointer.y - drag.label.dy });
      if (!at) return;
      drag.moved = true;
      const point = pointOnPath(element, at.share);
      api.updateScene({
        elements: wholeScene(api).map((el) => (el.id === drag.label.id ? bump(el, { labelPosition: at.share, x: point.x - el.width / 2, y: point.y - el.height / 2 }) : el)),
        captureUpdate: CaptureUpdateAction.EVENTUALLY,
      });
      return;
    }
    if (drag.pull) {
      // A bend starts when the dot is pulled. A click or double-click on it changes nothing.
      if (Math.hypot(event.clientX - drag.pull.x, event.clientY - drag.pull.y) < 4) return;
      writePoints(api, element.id, insertVertex(getAbsolutePoints(element), drag.pull.segmentIndex, drag.pull.mid));
      drag.pull = null; drag.inserted = true;
      return void onWindowMove(event);
    }
    drag.moved = true;
    forgetHover(api);
    const points = getAbsolutePoints(element);
    const pointer = toScene(view, event.clientX, event.clientY);
    const raw = { x: pointer.x - (drag.grab?.x || 0), y: pointer.y - (drag.grab?.y || 0) };
    const isEnd = drag.index === 0 || drag.index === points.length - 1;
    const shapes = connectableShapes(liveElements(api));
    const bypass = isBypass(event);
    const isStart = drag.index === 0;
    const snap = isEnd ? loosen(resolveConnectorEnd(raw, points[isStart ? 1 : drag.index - 1], shapes, {
      zoom: view.zoom, bypass, excludeIds: [element.id], stickyId: drag.stickyId, type: element.type, scene: liveElements(api),
      otherShapeId: readConnectorBindings(element)[isStart ? "end" : "start"]?.elementId ?? null,
    }), raw, view.zoom) : null;
    drag.stickyId = snap?.shapeId ?? null;
    let target = raw;
    if (snap) {
      target = { x: snap.x, y: snap.y }; // exact border / port: gap 0
    } else {
      const anchor = drag.index === 0 ? points[1] : points[drag.index - 1];
      const angle = softSnapAngle(anchor, raw, { disabled: event.altKey || event.metaKey, maxShift: MAX_ANGLE_SHIFT_PX / view.zoom });
      target = angle.point; // the 15° snap still applies, but the angle is not shown
    }
    const next = moveVertex(points, drag.index, target);
    const binding = isEnd ? { [drag.index === 0 ? "start" : "end"]: snap || null } : null;
    writePoints(api, element.id, next, { binding });
    setHint({
      shape: snap?.shape || null,
      ports: snap && !snap.spot ? getConnectionPorts(snap.shape) : [],
      snapPort: snap,
    });
  }, [apiRef]);

  const endDragOnBlurRef = useRef(() => {});
  const endDrag = useCallback((event) => {
    const drag = dragRef.current;
    if (!drag || (event && event.pointerId !== drag.pointerId)) return;
    window.removeEventListener("pointermove", onWindowMove, true);
    window.removeEventListener("pointerup", endDrag, true);
    window.removeEventListener("pointercancel", endDrag, true);
    window.removeEventListener("blur", endDragOnBlurRef.current);
    dragRef.current = null;
    connectorActivity.dragId = null;
    setHint(null);
    const api = apiRef?.current;
    if (api && (drag.moved || drag.inserted)) {
      if (drag.body && drag.inserted) {
        const points = getAbsolutePoints(api.getSceneElements().find((el) => el.id === drag.elementId) || { points: [] });
        const [a, p, b] = [drag.index - 1, drag.index, drag.index + 1].map((index) => points[index]);
        const length = a && p && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
        const view = getView(api);
        if (length && view && Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / length <= KINK_PX / view.zoom) writePoints(api, drag.elementId, removeVertex(points, drag.index));
      }
      // One IMMEDIATELY update closes the gesture so the whole drag (including a
      // pulled-out midpoint) is a single undo step. Where the press also selected the arrow, the editor notes the
      // selection down on this same release, and the drag with it: a step of our own would leave two to undo.
      api.updateScene({
        elements: wholeScene(api).map((el) => (el.id === (drag.label?.id || drag.elementId) ? bump(el, {}) : el)),
        captureUpdate: drag.alsoSelected ? CaptureUpdateAction.EVENTUALLY : CaptureUpdateAction.IMMEDIATELY,
      });
    }
    rerender();
  }, [apiRef, onWindowMove, rerender]);

  const startDrag = useCallback((drag) => {
    dragRef.current = drag;
    forgetHover(apiRef?.current);
    connectorActivity.dragId = drag.elementId; // reconcile leaves a connector alone while its handle is dragged
    window.addEventListener("pointermove", onWindowMove, true);
    window.addEventListener("pointerup", endDrag, true);
    window.addEventListener("pointercancel", endDrag, true);
    // Releasing outside the window or losing focus must still end the drag.
    endDragOnBlurRef.current = () => endDrag(null);
    window.addEventListener("blur", endDragOnBlurRef.current);
  }, [apiRef, endDrag, onWindowMove]);

  const beginDrag = useCallback((event, elementId, index, pull = null) => {
    event.preventDefault();
    event.stopPropagation();
    startDrag({ elementId, index, pointerId: event.pointerId, moved: false, inserted: false, pull, stickyId: null });
  }, [startDrag]);

  /* ---------- drag on the arrow itself: an attached arrow bends, its words slide, and both ends stay where they are ---------- */
  useEffect(() => {
    if (!enabled) return undefined;
    let press = null;
    const onDown = (event) => {
      const onCanvas = event.target instanceof Element && event.target.matches("canvas.excalidraw__canvas.interactive") && canvasRootRef?.current?.contains(event.target);
      press = onCanvas && event.button === 0 && event.isPrimary && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey
        ? { id: event.pointerId, x: event.clientX, y: event.clientY, selected: apiRef?.current?.getAppState?.().selectedElementIds || {} } : null;
    };
    const onMove = (event) => {
      if (!press || event.pointerId !== press.id) return;
      if (press.taken) return void event.stopPropagation(); // the editor would move the arrow as a whole
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < BODY_DRAG_PX) return;
      const api = apiRef?.current;
      const view = getView(api);
      const grip = view && !dragRef.current ? gripOf(api, view, toScene(view, press.x, press.y)) : null;
      if (!grip) { press = null; return; }
      press.taken = true;
      event.stopPropagation();
      if (grip.insert) writePoints(api, grip.element.id, insertVertex(getAbsolutePoints(grip.element), grip.insert.segment, grip.insert));
      startDrag({ elementId: grip.element.id, index: grip.index, pointerId: event.pointerId, moved: false, inserted: Boolean(grip.insert), pull: null, stickyId: null, body: true, alsoSelected: !press.selected[grip.element.id], grab: grip.grab, label: grip.label });
      onWindowMove(event);
    };
    const onUp = () => { press = null; };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [apiRef, canvasRootRef, enabled, onWindowMove, startDrag]);

  const deleteBend = useCallback((elementId, index) => {
    const api = apiRef?.current;
    const element = api?.getSceneElements().find((el) => el.id === elementId);
    if (!element) return;
    const points = getAbsolutePoints(element);
    const next = removeVertex(points, index);
    if (next === points) return;
    writePoints(api, elementId, next, { capture: CaptureUpdateAction.IMMEDIATELY });
    rerender();
  }, [apiRef, rerender]);

  const onVertexPointerDown = (event, element, index) => {
    if (event.button !== 0) return;
    if (event.altKey) {
      // Alt + click removes an intermediate bend (endpoints are protected).
      event.preventDefault();
      event.stopPropagation();
      deleteBend(element.id, index);
      return;
    }
    beginDrag(event, element.id, index);
  };

  const onMidpointPointerDown = (event, element, segmentIndex, mid) => {
    if (event.button !== 0) return;
    beginDrag(event, element.id, segmentIndex + 1, { x: event.clientX, y: event.clientY, segmentIndex, mid });
  };

  /** The "+" dots lie on the arrow, mostly right where its text goes: a double-click there writes, as anywhere else on it. */
  const onMidpointDoubleClick = (event, element) => {
    event.preventDefault();
    event.stopPropagation();
    if (element.type !== "arrow") return;
    const target = canvasRootRef?.current?.querySelector(".excalidraw-container") || document;
    target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
  };

  useEffect(() => () => {
    connectorActivity.dragId = null;
    window.removeEventListener("pointermove", onWindowMove, true);
    window.removeEventListener("pointerup", endDrag, true);
    window.removeEventListener("pointercancel", endDrag, true);
    window.removeEventListener("blur", endDragOnBlurRef.current);
  }, [endDrag, onWindowMove]);

  // A tool switch or a new selection must not leave connection markers behind.
  const liveAppState = apiRef?.current?.getAppState?.();
  const gestureResetKey = [
    liveAppState?.activeTool?.type,
    Object.keys(liveAppState?.selectedElementIds || {}).filter((id) => liveAppState.selectedElementIds[id]).join(","),
    liveAppState?.zenModeEnabled ? "zen" : "",
  ].join("|");
  useEffect(() => {
    const tool = liveAppState?.activeTool?.type;
    if (!dragRef.current && tool !== "arrow" && tool !== "line") setHint((current) => (current ? null : current));
  }, [gestureResetKey]);

  /* ---------- drawing assist: port highlight, snap on commit ---------- */
  useEffect(() => {
    if (!enabled) return undefined;
    const root = canvasRootRef?.current;
    if (!root) return undefined;
    let frame = 0;
    let latest = null;
    const cancelHint = () => { if (frame) { cancelAnimationFrame(frame); frame = 0; } };

    const isDrawingTool = (state) => ["arrow", "line"].includes(state?.activeTool?.type);

    // From the first move until the finished line has been tidied up, the scene reconcile leaves it alone.
    const trackDraft = (draft, event) => {
      drawRef.current = { ...drawRef.current, id: draft.id, alt: isBypass(event) };
      connectorActivity.dragId = draft.id;
    };

    const computeHint = () => {
      frame = 0;
      const api = apiRef?.current;
      const view = getView(api);
      if (!api || !view || !latest || dragRef.current) return;
      // Port dots, target outline and anchor ring belong to the arrow / line tools only.
      if (!isDrawingTool(view.state)) { setHint((current) => (current ? null : current)); return; }
      const draft = view.state.multiElement || view.state.newElement;
      const drafting = draft && LINEAR_TYPES.has(draft.type) ? draft : null;
      if (drafting) trackDraft(drafting, latest);
      const raw = toScene(view, latest.clientX, latest.clientY);
      const shapes = connectableShapes(liveElements(api));
      const options = { zoom: view.zoom, bypass: isBypass(latest), excludeIds: draft ? [draft.id] : [], stickyId: drawRef.current.stickyId, type: draft?.type, scene: liveElements(api) };
      const drawn = drafting && !drafting.elbowed ? getAbsolutePoints(drafting) : [];
      // While drawing, show only what releasing now would really attach to.
      const snap = drawn.length > 1
        ? resolveConnectorEnds([...drawn.slice(0, -1), raw], shapes, options).end
        : resolveSmartBinding(raw, shapes, options) || (view.state.activeTool?.type === "arrow" ? resolvePathTarget(raw, null, options) : null);
      drawRef.current.stickyId = snap?.shapeId ?? null;
      // Without a snap, still preview the ports of the shape the cursor is approaching (~3x reach).
      // A picture shows none: every spot in it will do.
      const nearby = snap ? (snap.spot ? null : snap.shape) : shapes.find((shape) => {
        if (isPicture(shape)) return false;
        const b = normalizeBounds(shape);
        const pad = 42 / view.zoom;
        return raw.x >= b.minX - pad && raw.x <= b.maxX + pad && raw.y >= b.minY - pad && raw.y <= b.maxY + pad;
      });
      setHint({
        shape: snap ? snap.shape : null,
        ports: nearby ? getConnectionPorts(nearby) : [],
        snapPort: snap,
      });
    };

    const onMove = (event) => {
      if (!(event.target instanceof Element) || !event.target.closest("canvas.excalidraw__canvas.interactive")) {
        if (!dragRef.current) setHint((current) => (current ? null : current));
        return;
      }
      latest = { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey };
      if (drawRef.current.id) drawRef.current.alt = isBypass(event);
      if (!frame) frame = requestAnimationFrame(computeHint);
    };

    // Snap a freshly committed arrow / line: ports within 14px for both ends, and
    // the soft 15° snap for each placed bend. Alt held at commit skips the angle snap.
    const finalize = () => {
      const api = apiRef?.current;
      const { id, alt } = drawRef.current;
      if (!api || !id) return;
      const state = api.getAppState?.();
      if (state?.multiElement || state?.newElement) return; // still drawing
      drawRef.current = { id: null, alt: false, stickyId: null };
      if (connectorActivity.dragId === id) connectorActivity.dragId = null;
      setHint(null); // the connection is made: drop the port dots, outline and anchor ring
      const element = api.getSceneElements().find((el) => el.id === id);
      if (!element || element.isDeleted || !LINEAR_TYPES.has(element.type)) return;
      const view = getView(api);
      if (element.elbowed) return void finishElbow(api, element, view, alt);
      const original = getAbsolutePoints(element);
      if (original.length < 2) return;
      let points = original.map((p) => ({ ...p }));
      const maxShift = MAX_ANGLE_SHIFT_PX / view.zoom;
      if (!alt) {
        for (let i = 1; i < points.length - 1; i += 1) points[i] = softSnapAngle(points[i - 1], points[i], { maxShift }).point;
      }
      const shapes = connectableShapes(liveElements(api));
      // The path chosen in the options bar: a fresh line has two points, its bends are made here.
      const style = points.length === 2 && state.currentItemLineGeometry || "straight";
      const curved = style === "curved" && Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) > 8 / view.zoom;
      const bendOf = (a, b, options) => { const [x, y] = curveBend([a.x, a.y], [b.x, b.y], options); return { x, y }; };
      const loop = curved && !alt && element.type === "arrow" ? loopOf(points, bendOf, shapes, { zoom: view.zoom, excludeIds: [id], type: element.type, scene: liveElements(api) }) : null;
      if (loop) points = loop;
      const last = points.length - 1;
      const closed = last > 1 && Math.hypot(points[0].x - points[last].x, points[0].y - points[last].y) <= 8 / view.zoom;
      const { start: startSnap, end: endSnap } = settleSnaps(points, resolveConnectorEnds(points, shapes, {
        zoom: view.zoom, bypass: alt, excludeIds: [id],
        nativeIds: { start: element.startBinding?.elementId, end: element.endBinding?.elementId }, type: element.type, scene: liveElements(api),
      }), shapes, { zoom: view.zoom });
      if (startSnap) points[0] = { x: startSnap.x, y: startSnap.y };
      if (endSnap) points[last] = { x: endSnap.x, y: endSnap.y };
      else if (!alt && !closed) points[last] = softSnapAngle(points[last - 1], points[last], { maxShift }).point;
      if (curved && !loop) points.splice(1, 0, bendOf(points[0], points[1]));
      let extra = null;
      if (points.length === 2 && (style === "elbow" || style === "rounded-elbow")) {
        const styled = applyLineGeometryStyle({ ...element, ...absolutePointsToPatch(points) }, style);
        points = getAbsolutePoints(styled);
        extra = { roundness: styled.roundness, customData: styled.customData };
      } else if (curved) extra = { roundness: { type: 2 }, customData: { ...element.customData, sketchiziLineGeometry: "curved" } };
      const changed = points.length !== original.length || points.some((p, i) => Math.abs(p.x - original[i].x) > 1e-6 || Math.abs(p.y - original[i].y) > 1e-6);
      if (!changed && !startSnap && !endSnap && !Object.values(readConnectorBindings(element)).some(Boolean)) return;
      writePoints(api, id, points, {
        // line and arrow take the same binding path; an end without a target loses any binding Excalidraw gave it
        binding: { start: startSnap, end: endSnap },
        extra,
        // The native commit already recorded the creation; refining it in place
        // must not add a second undo step.
        capture: CaptureUpdateAction.NEVER,
      });
    };
    const scheduleFinalize = () => {
      // A quick stroke can end before the first animation frame has seen it.
      const state = apiRef?.current?.getAppState?.();
      const draft = state?.multiElement || state?.newElement;
      if (draft && LINEAR_TYPES.has(draft.type) && drawRef.current.id !== draft.id) trackDraft(draft, latest);
      cancelHint();
      window.setTimeout(() => requestAnimationFrame(finalize), 0);
    };
    const onKeyDown = (event) => {
      if (event.key === "Enter" || event.key === "Escape") {
        cancelHint();
        scheduleFinalize();
      }
    };
    // The double-click that finishes an arrow is not a double-click on it, which starts a label.
    let drawnAt = 0;
    const noteDraft = () => { if (LINEAR_TYPES.has(apiRef?.current?.getAppState?.()?.multiElement?.type)) drawnAt = performance.now(); };
    const onDoubleClick = (event) => {
      if (performance.now() - drawnAt < 700) event.stopPropagation();
      scheduleFinalize();
    };
    const onToolLeave = () => setHint((current) => (current ? null : current));

    window.addEventListener("pointerdown", noteDraft, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", scheduleFinalize, true);
    window.addEventListener("pointercancel", cancelHint, true);
    window.addEventListener("blur", cancelHint);
    window.addEventListener("dblclick", onDoubleClick, true);
    window.addEventListener("keydown", onKeyDown, true);
    root.addEventListener("pointerleave", onToolLeave);
    return () => {
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerdown", noteDraft, true);
      window.removeEventListener("pointerup", scheduleFinalize, true);
      window.removeEventListener("pointercancel", cancelHint, true);
      window.removeEventListener("blur", cancelHint);
      window.removeEventListener("dblclick", onDoubleClick, true);
      window.removeEventListener("keydown", onKeyDown, true);
      root.removeEventListener("pointerleave", onToolLeave);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [apiRef, canvasRootRef, enabled]);

  /* ---------- keep handles glued to the line while it is resized / moved ---------- */
  // SketchiziCanvas pauses its own re-renders while the pointer is down, so after a resize the vertex and "+" handles
  // stayed at the old size until a late canvasRevision arrived. Follow the change stream (one render per frame) and
  // re-sync a few times after the pointer is released.
  const apiForEffect = apiRef?.current;
  useEffect(() => {
    if (!enabled || !apiForEffect?.onChange) return undefined;
    let frame = 0;
    const timers = [];
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; rerender(); });
    };
    const unsubscribe = apiForEffect.onChange((_elements, appState) => {
      const ids = appState?.selectedElementIds || {};
      if (Object.keys(ids).some((id) => ids[id])) schedule();
    });
    const settle = () => {
      schedule();
      timers.push(window.setTimeout(schedule, 50), window.setTimeout(schedule, 200));
    };
    window.addEventListener("pointerup", settle, true);
    window.addEventListener("pointercancel", settle, true);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      timers.forEach((id) => window.clearTimeout(id));
      if (typeof unsubscribe === "function") unsubscribe();
      window.removeEventListener("pointerup", settle, true);
      window.removeEventListener("pointercancel", settle, true);
    };
  }, [apiForEffect, enabled, rerender]);

  /* ---------- render ---------- */
  const api = apiRef?.current;
  const view = enabled ? getView(api) : null;
  if (!view) return null;
  const { state } = view;
  const drawing = Boolean(state.multiElement || state.newElement);
  // Connection markers are only valid during an arrow / line gesture or a handle drag.
  const hintActive = Boolean(dragRef.current) || ["arrow", "line"].includes(state.activeTool?.type);
  const selectedIds = Object.keys(state.selectedElementIds || {}).filter((id) => state.selectedElementIds[id]);
  const element = selectedIds.length === 1 ? liveElements(api).find((el) => el.id === selectedIds[0]) : null;
  // Triangle, hexagon ...: a shape is resized as a whole. Bending one point would break it.
  const rigid = Boolean(element && rigidShapeKind(element));
  const rigidBox = rigid && isMobileDevice(api) && !element.locked && !(Math.abs(Number(element.angle) || 0) > 1e-6)
    && !drawing && state.activeTool?.type === "selection" ? boundsOfPoints(getAbsolutePoints(element)) : null;
  const editable = element && !rigid && LINEAR_TYPES.has(element.type) && !element.elbowed && !element.locked &&
    !(Math.abs(Number(element.angle) || 0) > 1e-6) && !state.editingLinearElement && !state.selectedLinearElement?.isEditing &&
    !drawing && state.activeTool?.type === "selection";
  const points = editable ? getAbsolutePoints(element) : [];
  // The dot would lie on the words. The line beside them bends just as well.
  const words = editable && element.boundElements?.length ? labelBox(element, new Map(liveElements(api).map((el) => [el.id, el]))) : null;
  const midpoints = editable ? getSegmentMidpoints(points, { zoom: view.zoom }).filter((mid) => !isIn(words, mid, 6 / view.zoom)) : [];

  const overlay = (
    <div className="sk-arrow-editor" aria-hidden="true" data-canvas-revision={canvasRevision}>
      {rigidBox && <RigidShapeBox box={rigidBox} view={view} onCornerPointerDown={(event, corner) => resizeRigidShape(api, element, rigidBox, corner, event)} />}
      {editable && midpoints.map((mid) => {
        const c = toClient(view, mid);
        return (
          <button
            key={`mid-${element.id}-${mid.segmentIndex}`}
            type="button"
            tabIndex={-1}
            className="sk-arrow-handle sk-arrow-handle-mid"
            style={{ left: c.x, top: c.y }}
            title={element.type === "arrow" ? "Drag to add a bend · double-click to write" : "Drag to add a bend"}
            onPointerDown={(event) => onMidpointPointerDown(event, element, mid.segmentIndex, mid)}
            onDoubleClick={(event) => onMidpointDoubleClick(event, element)}
          >+</button>
        );
      })}
      {editable && points.map((point, index) => {
        const c = toClient(view, point);
        const isEnd = index === 0 || index === points.length - 1;
        return (
          <button
            key={`vtx-${element.id}-${index}`}
            type="button"
            tabIndex={-1}
            className={`sk-arrow-handle sk-arrow-handle-vertex${isEnd ? " is-endpoint" : ""}${dragRef.current?.index === index ? " is-dragging" : ""}`}
            style={{ left: c.x, top: c.y }}
            title={isEnd ? "Drag to move (Alt: free angle)" : "Drag to move · double-click or Alt+click to delete"}
            onPointerDown={(event) => onVertexPointerDown(event, element, index)}
            onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation(); if (!isEnd) deleteBend(element.id, index); }}
          />
        );
      })}
      {hintActive && hint?.shape && <TargetOutline shape={hint.shape} view={view} />}
      {hintActive && hint?.ports?.map((port) => {
        const c = toClient(view, port);
        const active = hint.snapPort?.portSnapped && hint.snapPort.shapeId === port.shapeId && hint.snapPort.side === port.side;
        return <span key={`${port.shapeId}-${port.side}`} className={`sk-arrow-port${active ? " is-active" : ""}`} style={{ left: c.x, top: c.y }} />;
      })}
      {hintActive && hint?.snapPort && (() => {
        const c = toClient(view, hint.snapPort.point);
        return <span className="sk-arrow-anchor-ring" style={{ left: c.x, top: c.y }} />;
      })()}
    </div>
  );
  return createPortal(overlay, document.body);
}

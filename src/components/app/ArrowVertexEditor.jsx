import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  absolutePointsToPatch,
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
  normalizeBounds,
  readConnectorBindings,
  resolveConnectorEnd,
  resolveConnectorEnds,
  resolveSmartBinding,
} from "../../features/canvas/connectorBinding.js";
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
const connectableShapes = (elements) => elements.filter(isConnectableShape);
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
function writePoints(api, elementId, absolutePoints, { binding = null, capture = CaptureUpdateAction.EVENTUALLY } = {}) {
  const scene = wholeScene(api);
  const target = scene.find((el) => el.id === elementId);
  if (!target) return;
  let patch = absolutePointsToPatch(absolutePoints);
  const shapeUpdates = new Map();
  if (binding) {
    for (const [which, snap] of Object.entries(binding)) {
      if (!snap && !target[`${which}Binding`]) continue; // nothing to clear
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
  const b = normalizeBounds(shape);
  if (!b) return null;
  const c = toClient(view, { x: b.cx, y: b.cy });
  const w = b.width * view.zoom;
  const h = b.height * view.zoom;
  const deg = ((Number(shape.angle) || 0) * 180) / Math.PI;
  const r = getShapeCornerRadius(shape) * view.zoom;
  // CSS custom properties only resolve inside `style`, not in SVG presentation attributes.
  const draw = ({ fill, stroke, strokeWidth }) => {
    const props = { style: { fill, stroke }, strokeWidth };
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

export default function ArrowVertexEditor({ apiRef, canvasRevision, canvasRootRef, canEdit = true, viewModeEnabled = false }) {
  const [, setTick] = useState(0);
  const [hint, setHint] = useState(null); // { ports: [], snapPort, badge: { x, y, text, snapped } }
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
    drag.moved = true;
    const points = getAbsolutePoints(element);
    const raw = toScene(view, event.clientX, event.clientY);
    const isEnd = drag.index === 0 || drag.index === points.length - 1;
    const shapes = connectableShapes(liveElements(api));
    const bypass = isBypass(event);
    const isStart = drag.index === 0;
    const snap = isEnd ? resolveConnectorEnd(raw, points[isStart ? 1 : drag.index - 1], shapes, {
      zoom: view.zoom, bypass, excludeIds: [element.id], stickyId: drag.stickyId,
      otherShapeId: readConnectorBindings(element)[isStart ? "end" : "start"]?.elementId ?? null,
    }) : null;
    drag.stickyId = snap?.shapeId ?? null;
    let target = raw;
    let badge;
    if (snap) {
      target = { x: snap.x, y: snap.y }; // exact border / port: gap 0
      badge = { text: snap.portSnapped ? "Port Snap" : "Edge Snap", snapped: true };
    } else {
      const anchor = drag.index === 0 ? points[1] : points[drag.index - 1];
      const angle = softSnapAngle(anchor, raw, { disabled: event.altKey || event.metaKey, maxShift: MAX_ANGLE_SHIFT_PX / view.zoom });
      target = angle.point; // the 15° snap still applies, but the angle is not shown
      badge = null;
    }
    const next = moveVertex(points, drag.index, target);
    const binding = isEnd ? { [drag.index === 0 ? "start" : "end"]: snap || null } : null;
    writePoints(api, element.id, next, { binding });
    const client = toClient(view, target);
    setHint({
      shape: snap?.shape || null,
      ports: snap ? getConnectionPorts(snap.shape) : [],
      snapPort: snap,
      badge: badge ? { ...badge, x: client.x, y: client.y } : null,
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
      // One IMMEDIATELY update closes the gesture so the whole drag (including a
      // pulled-out midpoint) is a single undo step.
      api.updateScene({
        elements: wholeScene(api).map((el) => (el.id === drag.elementId ? bump(el, {}) : el)),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    }
    rerender();
  }, [apiRef, onWindowMove, rerender]);

  const beginDrag = useCallback((event, elementId, index, inserted) => {
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = { elementId, index, pointerId: event.pointerId, moved: false, inserted, stickyId: null };
    connectorActivity.dragId = elementId; // reconcile leaves a connector alone while its handle is dragged
    window.addEventListener("pointermove", onWindowMove, true);
    window.addEventListener("pointerup", endDrag, true);
    window.addEventListener("pointercancel", endDrag, true);
    // Releasing outside the window or losing focus must still dismiss the angle badge.
    endDragOnBlurRef.current = () => endDrag(null);
    window.addEventListener("blur", endDragOnBlurRef.current);
  }, [endDrag, onWindowMove]);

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
    beginDrag(event, element.id, index, false);
  };

  const onMidpointPointerDown = (event, element, segmentIndex, mid) => {
    if (event.button !== 0) return;
    const api = apiRef?.current;
    if (!api) return;
    // Insert the vertex immediately and keep dragging it in the same gesture.
    const points = getAbsolutePoints(element);
    writePoints(api, element.id, insertVertex(points, segmentIndex, mid));
    beginDrag(event, element.id, segmentIndex + 1, true);
  };

  useEffect(() => () => {
    connectorActivity.dragId = null;
    window.removeEventListener("pointermove", onWindowMove, true);
    window.removeEventListener("pointerup", endDrag, true);
    window.removeEventListener("pointercancel", endDrag, true);
    window.removeEventListener("blur", endDragOnBlurRef.current);
  }, [endDrag, onWindowMove]);

  // The badge is gesture-only: a tool switch, selection change or Focus Mode toggle dismisses it.
  const liveAppState = apiRef?.current?.getAppState?.();
  const gestureResetKey = [
    liveAppState?.activeTool?.type,
    Object.keys(liveAppState?.selectedElementIds || {}).filter((id) => liveAppState.selectedElementIds[id]).join(","),
    liveAppState?.zenModeEnabled ? "zen" : "",
  ].join("|");
  useEffect(() => {
    const tool = liveAppState?.activeTool?.type;
    // Leaving the arrow / line tools (or changing selection) must not leave connection markers behind.
    if (!dragRef.current && tool !== "arrow" && tool !== "line") { setHint((current) => (current ? null : current)); return; }
    setHint((current) => (current?.badge ? { ...current, badge: null } : current));
  }, [gestureResetKey]);

  /* ---------- drawing assist: port highlight + angle badge, snap on commit ---------- */
  useEffect(() => {
    if (!enabled) return undefined;
    const root = canvasRootRef?.current;
    if (!root) return undefined;
    let frame = 0;
    let latest = null;
    let pointerPressed = false;

    // Drop the angle / snap badge (keeps the hover port preview). Called whenever a gesture ends.
    const clearAngleHud = () => {
      pointerPressed = false;
      if (frame) { cancelAnimationFrame(frame); frame = 0; }
      setHint((current) => (current?.badge ? { ...current, badge: null } : current));
    };
    const onPointerDown = (event) => {
      if (event.button === 0) pointerPressed = true;
    };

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
      const options = { zoom: view.zoom, bypass: isBypass(latest), excludeIds: draft ? [draft.id] : [], stickyId: drawRef.current.stickyId };
      const drawn = drafting && !drafting.elbowed ? getAbsolutePoints(drafting) : [];
      // While drawing, show only what releasing now would really attach to.
      const snap = drawn.length > 1
        ? resolveConnectorEnds([...drawn.slice(0, -1), raw], shapes, options).end
        : resolveSmartBinding(raw, shapes, options);
      drawRef.current.stickyId = snap?.shapeId ?? null;
      let badge = null;
      // Badge only while a gesture is live: pointer held, or a click-by-click multi-point draft in progress.
      const gestureActive = pointerPressed || Boolean(view.state.multiElement);
      if (!gestureActive) {
        badge = null;
      } else if (snap) {
        const client = toClient(view, snap.point);
        badge = { text: snap.portSnapped ? "Port Snap" : "Edge Snap", snapped: true, x: client.x, y: client.y };
      }
      // No angle readout while drawing lines / arrows; only the Port / Edge snap label above is shown.
      // Without a snap, still preview the ports of the shape the cursor is approaching (~3x reach).
      const nearby = snap ? snap.shape : shapes.find((shape) => {
        const b = normalizeBounds(shape);
        const pad = 42 / view.zoom;
        return raw.x >= b.minX - pad && raw.x <= b.maxX + pad && raw.y >= b.minY - pad && raw.y <= b.maxY + pad;
      });
      setHint({
        shape: snap ? snap.shape : null,
        ports: nearby ? getConnectionPorts(nearby) : [],
        snapPort: snap,
        badge,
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
      clearAngleHud(); // creation committed
      setHint(null); // the connection is made: drop the port dots, outline and anchor ring
      const element = api.getSceneElements().find((el) => el.id === id);
      if (!element || element.isDeleted || !LINEAR_TYPES.has(element.type) || element.elbowed) return;
      const view = getView(api);
      const original = getAbsolutePoints(element);
      if (original.length < 2) return;
      const points = original.map((p) => ({ ...p }));
      const maxShift = MAX_ANGLE_SHIFT_PX / view.zoom;
      if (!alt) {
        for (let i = 1; i < points.length - 1; i += 1) points[i] = softSnapAngle(points[i - 1], points[i], { maxShift }).point;
      }
      const shapes = connectableShapes(liveElements(api));
      const last = points.length - 1;
      const closed = last > 1 && Math.hypot(points[0].x - points[last].x, points[0].y - points[last].y) <= 8 / view.zoom;
      const { start: startSnap, end: endSnap } = resolveConnectorEnds(points, shapes, {
        zoom: view.zoom, bypass: alt, excludeIds: [id],
        nativeIds: { start: element.startBinding?.elementId, end: element.endBinding?.elementId },
      });
      if (startSnap) points[0] = { x: startSnap.x, y: startSnap.y };
      if (endSnap) points[last] = { x: endSnap.x, y: endSnap.y };
      else if (!alt && !closed) points[last] = softSnapAngle(points[last - 1], points[last], { maxShift }).point;
      const changed = points.some((p, i) => Math.abs(p.x - original[i].x) > 1e-6 || Math.abs(p.y - original[i].y) > 1e-6);
      if (!changed && !startSnap && !endSnap && !element.startBinding && !element.endBinding) return;
      writePoints(api, id, points, {
        // line and arrow take the same binding path; an end without a target loses any binding Excalidraw gave it
        binding: { start: startSnap, end: endSnap },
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
      clearAngleHud(); // pointer released anywhere
      window.setTimeout(() => requestAnimationFrame(finalize), 0);
    };
    const onKeyDown = (event) => {
      if (event.key === "Enter" || event.key === "Escape") {
        clearAngleHud();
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
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", scheduleFinalize, true);
    window.addEventListener("pointercancel", clearAngleHud, true);
    window.addEventListener("blur", clearAngleHud);
    window.addEventListener("dblclick", onDoubleClick, true);
    window.addEventListener("keydown", onKeyDown, true);
    root.addEventListener("pointerleave", onToolLeave);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerdown", noteDraft, true);
      window.removeEventListener("pointerup", scheduleFinalize, true);
      window.removeEventListener("pointercancel", clearAngleHud, true);
      window.removeEventListener("blur", clearAngleHud);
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
  const midpoints = editable ? getSegmentMidpoints(points, { zoom: view.zoom }) : [];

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
            title="Drag to add a bend"
            onPointerDown={(event) => onMidpointPointerDown(event, element, mid.segmentIndex, mid)}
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
      {hint?.badge && (
        <span className={`sk-arrow-badge${hint.badge.snapped ? " is-snapped" : ""}`} style={{ left: hint.badge.x + 14, top: hint.badge.y - 26 }}>
          {hint.badge.text}
        </span>
      )}
    </div>
  );
  return createPortal(overlay, document.body);
}

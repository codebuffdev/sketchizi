import { useEffect, useState } from "react";
import { restLines, selectionBox, snapShift, snapTargets } from "../../features/canvas/dragSnap.js";
import {
  sceneToCanvasPixel, calculatePlacementGuides, clientToScene, PLACEMENT_TOOLS, PLACEMENT_SNAP_TOOLS, elementsNearViewport,
} from "../../features/canvas/alignmentGuides.js";

const EMPTY_GUIDES = [];
const KEYBOARD_GUIDE_MS = 750;
const UI_SELECTOR = "button, input, textarea, select, [role='menu'], .App-menu, .Island, .popover";
const TICK = 3.5; // half of the 7px crosshair / ruler tick
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
// During a drag these overlays are recomputed every frame but usually come out identical; returning the previous
// object lets React skip the render instead of rebuilding the SVG for nothing.
const sameOverlay = (a, b) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
const sameGuides = (a, b) => a.length === b.length && a.every((guide, index) => Object.keys(guide).every((key) => guide[key] === b[index][key]));
const pointerScene = (event, appState, zoom) => ({ x: event.clientX / zoom - (Number(appState.scrollX) || 0), y: event.clientY / zoom - (Number(appState.scrollY) || 0) });
const zoomOf = (appState) => Math.max(0.1, Number(appState.zoom?.value ?? appState.zoom) || 1);
const idsOf = (appState) => new Set(Object.entries(appState.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id));

export default function AlignmentGuides({ canvasRootRef, apiRef, canEdit, viewModeEnabled }) {
  const [guides, setGuides] = useState(EMPTY_GUIDES);
  const [overlay, setOverlay] = useState({ left: 0, top: 0, width: 0, height: 0 });
  // Pre-placement ruler guide (creation tools, before any click). Kept mounted
  // with `visible: false` so it can fade out instead of vanishing.
  const [placement, setPlacement] = useState(null);
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) {
      setGuides(EMPTY_GUIDES);
      setPlacement(null);
      return undefined;
    }
    let dragging = false;
    let keyTimer = 0;
    let pressed = false;        // a creation-tool press/drag is in progress
    let altHeld = false;        // Alt/Option suppresses guides and snapping
    let hover = null;           // last hovering pointer position (client px)
    let hoverFrame = 0;
    let redispatching = false;  // true while we re-fire a snapped pointerdown
    let activePointerId = null;
    let held = null;            // the drag: where it began, the box as it was then, what it can line up with

    const hidePlacement = () => setPlacement((current) => (current && current.visible ? { ...current, visible: false } : current));

    const updateHover = () => {
      hoverFrame = 0;
      if (!hover || pressed || dragging || altHeld) { hidePlacement(); return; }
      const api = apiRef?.current;
      if (!api) return;
      const appState = api.getAppState?.() || {};
      const tool = appState.activeTool?.type;
      // Typing / mid-draw: never show the ruler over the user's work.
      if (!PLACEMENT_TOOLS.has(tool) || appState.editingTextElement || appState.newElement) { hidePlacement(); return; }
      const viewport = root.querySelector(".excalidraw");
      if (!viewport) { hidePlacement(); return; }
      const viewportRect = viewport.getBoundingClientRect();
      if (hover.x < viewportRect.left || hover.x > viewportRect.right || hover.y < viewportRect.top || hover.y > viewportRect.bottom) { hidePlacement(); return; }
      const scene = clientToScene(hover.x, hover.y, viewportRect, appState);
      const result = calculatePlacementGuides(api.getSceneElements?.() || [], { x: scene.x, y: scene.y }, { tool });
      if (!result.active) { hidePlacement(); return; }
      const rootRect = root.getBoundingClientRect();
      setOverlay({ left: viewportRect.left - rootRect.left, top: viewportRect.top - rootRect.top, width: viewportRect.width, height: viewportRect.height });
      const px = (axis, value) => sceneToCanvasPixel(value, axis === "x" ? appState.scrollX : appState.scrollY, scene.zoom);
      const cx = px("x", result.snappedX);
      const cy = px("y", result.snappedY);
      const view = { visible: true, cx, cy, width: viewportRect.width, height: viewportRect.height, v: null, h: null };
      if (result.x) view.v = {
        x: px("x", result.x.position), y1: px("y", result.x.start), y2: px("y", result.x.end),
        label: result.x.label, indent: result.x.kind === "indent", parentX: px("x", result.x.parentLeft),
      };
      if (result.y) view.h = { y: px("y", result.y.position), x1: px("x", result.y.start), x2: px("x", result.y.end), label: result.y.label };
      setPlacement(view);
    };
    const scheduleHover = () => { if (!hoverFrame) hoverFrame = requestAnimationFrame(updateHover); };

    const clear = () => {
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
      hover = null;
      pressed = false;
      setPlacement(null);
      dragging = false;
      activePointerId = null;
      held = null;
      setGuides(EMPTY_GUIDES);
      if (keyTimer) clearTimeout(keyTimer);
      keyTimer = 0;
    };

    /** Shows what the box stands in line with. */
    const show = (box, targets, appState) => {
      const viewport = root.querySelector(".excalidraw");
      if (!viewport) return false;
      const zoom = zoomOf(appState), rootRect = root.getBoundingClientRect(), rect = viewport.getBoundingClientRect();
      const nextOverlay = { left: rect.left - rootRect.left, top: rect.top - rootRect.top, width: rect.width, height: rect.height };
      setOverlay((current) => (sameOverlay(current, nextOverlay) ? current : nextOverlay));
      const { lines, gaps } = restLines(box, targets, zoom);
      const next = [...lines.map((line) => ({ ...line, kind: "line" })), ...gaps.map((gap) => ({ ...gap, kind: "gap" }))].map(({ axis, at, from, to, kind }) => {
        const along = axis === "x" ? "y" : "x"; // a line that x agrees on runs down the page; a gap is measured along its own axis
        const [place, run] = kind === "line" ? [axis, along] : [along, axis];
        const px = (which, value) => sceneToCanvasPixel(value, which === "x" ? appState.scrollX : appState.scrollY, zoom);
        return { kind, down: run === "y", at: px(place, at), from: px(run, from), to: px(run, to) };
      });
      setGuides((current) => (sameGuides(current, next) ? current : next));
      return next.length > 0;
    };
    const targetsFor = (appState, ids) => snapTargets(elementsNearViewport(apiRef.current?.getSceneElements?.() || [], appState, ids, 0), ids);

    // Arrow-key nudges are applied by Excalidraw; look after it has moved
    // the element and keep the lines up briefly. Keyboard nudges never snap:
    // a 1px step would otherwise be pulled back inside the snap zone.
    const onNudgeKey = (event) => {
      if (!event.key.startsWith("Arrow") || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (apiRef?.current?.getAppState?.()?.editingTextElement) return;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (dragging) return;
        const appState = apiRef?.current?.getAppState?.() || {}, ids = idsOf(appState);
        const box = ids.size ? selectionBox(apiRef.current.getSceneElements?.() || [], ids) : null;
        const shown = box && show(box, targetsFor(appState, ids), appState);
        if (keyTimer) clearTimeout(keyTimer);
        keyTimer = shown ? setTimeout(() => { keyTimer = 0; setGuides(EMPTY_GUIDES); }, KEYBOARD_GUIDE_MS) : 0;
        if (!shown) setGuides(EMPTY_GUIDES);
      }));
    };

    /**
     * The selection sticks to a line while it is held: the editor is told the pointer is where the selection would be in line.
     * Nothing is written to the drawing here, so a drag stays one step to undo. Alt, Ctrl, Shift and the grid switch it off.
     */
    const stick = (event) => {
      const appState = apiRef?.current?.getAppState?.() || {};
      const zoom = zoomOf(appState), at = pointerScene(event, appState, zoom);
      if (!held.moving && appState.selectedElementsAreBeingDragged) held.moving = true;
      if (!held.moving) {
        // Until the editor starts to move it, the selection stands where it was picked up.
        held.ids = idsOf(appState);
        held.box = held.ids.size ? selectionBox(apiRef.current?.getSceneElements?.() || [], held.ids) : null;
        return;
      }
      if (!held.box) return;
      const view = `${appState.scrollX} ${appState.scrollY} ${zoom}`;
      if (held.view !== view) { held.view = view; held.targets = targetsFor(appState, held.ids); }
      if (!held.targets.length || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || appState.gridModeEnabled) { setGuides(EMPTY_GUIDES); return; }
      const dx = at.x - held.start.x, dy = at.y - held.start.y;
      const box = { ...held.box, left: held.box.left + dx, right: held.box.right + dx, top: held.box.top + dy, bottom: held.box.bottom + dy };
      const shift = snapShift(box, held.targets, zoom);
      if (shift.dx || shift.dy) {
        const x = event.clientX + shift.dx * zoom, y = event.clientY + shift.dy * zoom;
        Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
      }
      show({ ...box, left: box.left + shift.dx, right: box.right + shift.dx, top: box.top + shift.dy, bottom: box.bottom + shift.dy }, held.targets, appState);
    };
    // Magnetic soft-snap: when a Text/Line/Arrow press lands inside the snap
    // zone, swallow it and re-fire the same pointerdown at the guide position.
    const snapPlacementPress = (event, target, appState, tool) => {
      if (!PLACEMENT_SNAP_TOOLS.has(tool) || event.altKey || event.isPrimary === false || appState.editingTextElement) return false;
      const viewport = root.querySelector(".excalidraw");
      const api = apiRef?.current;
      if (!viewport || !api) return false;
      const scene = clientToScene(event.clientX, event.clientY, viewport.getBoundingClientRect(), appState);
      const result = calculatePlacementGuides(api.getSceneElements?.() || [], { x: scene.x, y: scene.y }, { tool });
      if (!result.active) return false;
      const dx = (result.snappedX - scene.x) * scene.zoom;
      const dy = (result.snappedY - scene.y) * scene.zoom;
      if (!dx && !dy) return false;
      event.stopImmediatePropagation();
      event.stopPropagation();
      const snapped = new PointerEvent("pointerdown", {
        bubbles: true, cancelable: true, composed: true, view: window,
        clientX: event.clientX + dx, clientY: event.clientY + dy,
        screenX: event.screenX + dx, screenY: event.screenY + dy,
        button: event.button, buttons: event.buttons, detail: event.detail,
        pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary,
        width: event.width, height: event.height, pressure: event.pressure,
        tiltX: event.tiltX, tiltY: event.tiltY,
        ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey,
      });
      redispatching = true;
      try { target.dispatchEvent(snapped); } finally { redispatching = false; }
      return true;
    };
    const onPointerDown = (event) => {
      if (redispatching) return;
      const target = event.target instanceof Element ? event.target : null;
      if (event.button !== 0 || !target?.closest(".excalidraw")) return;
      // Selection handles and interaction overlays receive pointer events too;
      // listening only for .layer-canvas misses those normal drag gestures.
      if (target.closest(UI_SELECTOR)) return;
      const appState = apiRef?.current?.getAppState?.() || {};
      const tool = appState.activeTool?.type;
      if (tool && tool !== "selection") {
        // Creation tool press: snap first, then fade the ruler out so it never
        // sits over typing or drawing.
        if (PLACEMENT_TOOLS.has(tool)) {
          snapPlacementPress(event, target, appState, tool);
          pressed = true;
          hover = null;
          hidePlacement();
        }
        return;
      }
      // An object can be selected by this very pointerdown. Do not require
      // a pre-existing selection, or the first drag of an unselected object
      // will never display guides. Scene selection is read on each frame.
      // Only the selection tool starts move-drag guides.
      if (appState.activeTool?.type && appState.activeTool.type !== "selection") return;
      if (event.isPrimary === false) return;
      dragging = true;
      activePointerId = event.pointerId;
      held = { start: pointerScene(event, appState, zoomOf(appState)), box: null, ids: null, targets: EMPTY_GUIDES, view: "", moving: false };
    };
    const onPointerMove = (event) => {
      altHeld = event.altKey;
      if (!dragging) {
        const target = event.target instanceof Element ? event.target : null;
        if (pressed || !target?.closest(".excalidraw") || target.closest(UI_SELECTOR)) { hover = null; hidePlacement(); return; }
        hover = { x: event.clientX, y: event.clientY };
        scheduleHover();
        return;
      }
      if (event.pointerId !== activePointerId) return;
      stick(event);
    };
    const onPointerEnd = (event) => {
      if (pressed) {
        // Resume hovering only after the next real pointer move, so the ruler
        // never reappears over a text editor that just opened.
        pressed = false;
        hover = null;
      }
      if (event.pointerId === activePointerId) {
        clear();
      }
    };
    const onKey = (event) => {
      if (event.key !== "Alt") return;
      altHeld = event.type === "keydown";
      if (altHeld) hidePlacement(); else scheduleHover();
    };
    const onLeave = () => { hover = null; hidePlacement(); };
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, { passive: true, capture: true }); // before the editor hears it
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onNudgeKey);
    window.addEventListener("keyup", onKey);
    root.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("keydown", onNudgeKey);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      clear();
    };
  }, [apiRef, canvasRootRef, canEdit, viewModeEnabled]);

  const dragSvg = guides.length ? (
    <svg className="sketchizi-alignment-guides" style={{ left: overlay.left, top: overlay.top, width: overlay.width, height: overlay.height }} viewBox={"0 0 " + Math.max(1, overlay.width) + " " + Math.max(1, overlay.height)} aria-hidden="true" focusable="false">
      {/* Keys must not contain the position: a moving guide would be removed and re-added on every pointer move, and each
          DOM insertion makes the browser re-evaluate the app-wide :has() rules. */}
      {guides.map(({ kind, down, at, from, to }, index) => (
        <path key={`${kind}-${index}`} data-guide-kind={kind} d={kind === "gap"
          ? (down ? `M${at} ${from}V${to}M${at - TICK} ${from}h${2 * TICK}M${at - TICK} ${to}h${2 * TICK}` : `M${from} ${at}H${to}M${from} ${at - TICK}v${2 * TICK}M${to} ${at - TICK}v${2 * TICK}`)
          : (down ? `M${at} ${from}V${to}` : `M${from} ${at}H${to}`)} />
      ))}
    </svg>
  ) : null;
  // Guides come and go many times during one drag. Mounting them straight under the canvas root made every
  // appearance a document-level change: the app's :has() rules restyled <html>/<body> and the document-wide
  // menu / popover observers re-scanned the page. A permanent, box-less wrapper keeps that churn local to it,
  // and data-canvas-churn tells those observers it can never hold a menu.
  return (
    <div className="sketchizi-guides-layer" data-canvas-churn="" aria-hidden="true" style={{ display: "contents" }}>
      {dragSvg}
      {placement && <PlacementRuler placement={placement} overlay={overlay} />}
    </div>
  );
}

/** Drafting-ruler overlay: guide line, 7px crosshair, indent bridge and pill. */
function PlacementRuler({ placement, overlay }) {
  const { cx, cy, v, h, visible } = placement;
  const width = Math.max(1, overlay.width);
  const height = Math.max(1, overlay.height);
  const pill = (label, kind, left, top) => (
    <span className="sketchizi-placement-pill" data-placement-kind={kind}
      style={{ left: clamp(left, 4, Math.max(4, width - 96)), top: clamp(top, 4, Math.max(4, height - 22)) }}>{label}</span>
  );
  return (
    <div className={`sketchizi-placement-guides${visible ? " is-visible" : ""}`} data-placement-guides="true"
      style={{ left: overlay.left, top: overlay.top, width: overlay.width, height: overlay.height }} aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} focusable="false">
        {v && <line className="placement-line" data-placement-axis="x" x1={v.x} x2={v.x} y1={v.y1} y2={v.y2} />}
        {h && <line className="placement-line" data-placement-axis="y" x1={h.x1} x2={h.x2} y1={h.y} y2={h.y} />}
        {v && <>
          <line className="placement-tick" x1={v.x - TICK} x2={v.x + TICK} y1={cy} y2={cy} />
          <line className="placement-tick" x1={v.x} x2={v.x} y1={cy - TICK} y2={cy + TICK} />
        </>}
        {h && !v && <>
          <line className="placement-tick" x1={cx - TICK} x2={cx + TICK} y1={h.y} y2={h.y} />
          <line className="placement-tick" x1={cx} x2={cx} y1={h.y - TICK} y2={h.y + TICK} />
        </>}
        {v?.indent && <>
          <line className="placement-bridge" x1={v.parentX} x2={v.x} y1={cy} y2={cy} />
          <line className="placement-tick" x1={v.parentX} x2={v.parentX} y1={cy - TICK} y2={cy + TICK} />
          <line className="placement-tick" x1={v.x} x2={v.x} y1={cy - TICK} y2={cy + TICK} />
        </>}
      </svg>
      {v && pill(v.label, v.indent ? "indent" : "align-left", v.x + 10, cy + 14)}
      {h && pill(h.label, "center-y", cx + 10, h.y - 26)}
    </div>
  );
}

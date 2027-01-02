import { useEffect, useState } from "react";
import { pointTargets, restLines, selectionBox, snapPoint, snapShift, snapTargets } from "../../features/canvas/dragSnap.js";
import { sceneToCanvasPixel, clientToScene, elementsNearViewport } from "../../features/canvas/alignmentGuides.js";
import { holdTextColumn } from "../../features/canvas/textOnDots.js";
import { presetKindOfTool } from "../../features/canvas/presetShapes.js";

const EMPTY_GUIDES = [];
const KEYBOARD_GUIDE_MS = 750;
const CLICK_PX = 8; // a press that moves less is a click
const DRAWING_TOOLS = new Set(["text", "line", "arrow", "rectangle", "diamond", "ellipse"]);
const UI_SELECTOR = "button, input, textarea, select, [role='menu'], .App-menu, .Island, .popover";
const TICK = 3.5; // half of the 7px crosshair / ruler tick
// During a drag these overlays are recomputed every frame but usually come out identical; returning the previous
// object lets React skip the render instead of rebuilding the SVG for nothing.
const sameOverlay = (a, b) => a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
const sameGuides = (a, b) => a.length === b.length && a.every((guide, index) => Object.keys(guide).every((key) => guide[key] === b[index][key]));
const pointerScene = (event, appState, zoom) => ({ x: event.clientX / zoom - (Number(appState.scrollX) || 0), y: event.clientY / zoom - (Number(appState.scrollY) || 0) });
const zoomOf = (appState) => Math.max(0.1, Number(appState.zoom?.value ?? appState.zoom) || 1);
/** What is being drawn, as far as lining up goes; null for the tools that go freely (pen, eraser, hand). */
const drawingTool = (appState) => {
  const type = appState.activeTool?.type;
  return DRAWING_TOOLS.has(type) ? type : presetKindOfTool(appState.activeTool);
};
const free = (event, appState, copying = false) => (event.altKey && !copying) || event.ctrlKey || event.metaKey || event.shiftKey || appState.gridModeEnabled;
const moveEvent = (event, x, y) => Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
const idsOf = (appState) => new Set(Object.entries(appState.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id));

export default function AlignmentGuides({ canvasRootRef, apiRef, canEdit, viewModeEnabled, textOnDots = false }) {
  const [guides, setGuides] = useState(EMPTY_GUIDES);
  const [overlay, setOverlay] = useState({ left: 0, top: 0, width: 0, height: 0 });
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) {
      setGuides(EMPTY_GUIDES);
      return undefined;
    }
    let dragging = false;
    let keyTimer = 0;
    let drawing = null;         // a press with a drawing tool: { id, tool, from }
    let hover = null;           // last hovering pointer position (client px)
    let hoverFrame = 0;
    let activePointerId = null;
    let held = null;            // the drag: where it began, the box as it was then, what it can line up with

    /** Lines for the point where something would begin, or is being pulled to. */
    const lineUp = (event, tool, appState, from = null) => {
      const viewport = root.querySelector(".excalidraw"), api = apiRef?.current;
      if (!viewport || !api) return null;
      const at = clientToScene(event.clientX, event.clientY, viewport.getBoundingClientRect(), appState);
      // What is being drawn is in the scene already: not a thing to line up with.
      const own = new Set([appState.newElement?.id, appState.multiElement?.id]);
      const elements = elementsNearViewport(api.getSceneElements?.() || [], appState, null, 0).filter((element) => !own.has(element.id));
      const result = snapPoint(at, pointTargets(elements, tool), { tool, zoom: at.zoom, from, steps: !textOnDots }); // the dots are the steps then
      return { ...result, clientX: event.clientX + (result.x - at.x) * at.zoom, clientY: event.clientY + (result.y - at.y) * at.zoom };
    };
    const hideHover = () => setGuides((current) => (current.length ? EMPTY_GUIDES : current));

    const updateHover = () => {
      hoverFrame = 0;
      const appState = apiRef?.current?.getAppState?.() || {};
      const tool = drawingTool(appState);
      // A note is put down around the pointer, not from its corner. While typing or drawing the lines stay away.
      if (!hover || drawing || dragging || !tool || tool === "sticky-note" || free(hover, appState) || appState.editingTextElement || appState.newElement) { hideHover(); return; }
      const result = lineUp(hover, tool, appState);
      if (!result?.lines.length) { hideHover(); return; }
      display({ lines: result.lines, gaps: result.indent ? [result.indent] : [], point: result }, appState);
    };
    const scheduleHover = () => { if (!hoverFrame) hoverFrame = requestAnimationFrame(updateHover); };

    const clear = () => {
      if (hoverFrame) cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
      hover = null;
      drawing = null;
      dragging = false;
      activePointerId = null;
      held = null;
      setGuides(EMPTY_GUIDES);
      if (keyTimer) clearTimeout(keyTimer);
      keyTimer = 0;
    };

    const display = ({ lines, gaps, point = null }, appState) => {
      const viewport = root.querySelector(".excalidraw");
      if (!viewport) return false;
      const zoom = zoomOf(appState), rootRect = root.getBoundingClientRect(), rect = viewport.getBoundingClientRect();
      const nextOverlay = { left: rect.left - rootRect.left, top: rect.top - rootRect.top, width: rect.width, height: rect.height };
      setOverlay((current) => (sameOverlay(current, nextOverlay) ? current : nextOverlay));
      const px = (which, value) => sceneToCanvasPixel(value, which === "x" ? appState.scrollX : appState.scrollY, zoom);
      const next = [...lines.map((line) => ({ ...line, kind: "line" })), ...gaps.map((gap) => ({ ...gap, kind: "gap" }))].map(({ axis, at, from, to, kind }) => {
        const along = axis === "x" ? "y" : "x"; // a line that x agrees on runs down the page; a gap is measured along its own axis
        const [place, run] = kind === "line" ? [axis, along] : [along, axis];
        return { kind, down: run === "y", at: px(place, at), from: px(run, from), to: px(run, to) };
      });
      if (point) next.push({ kind: "point", down: false, at: px("y", point.y), from: px("x", point.x), to: 0 });
      setGuides((current) => (sameGuides(current, next) ? current : next));
      return next.length > 0;
    };
    /** Shows what the box stands in line with. */
    const show = (box, targets, appState) => display(restLines(box, targets, zoomOf(appState)), appState);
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
     * Nothing is written to the drawing here, so a drag stays one step to undo. Alt, Ctrl, Shift and the grid switch it off;
     * Alt held from the start makes a copy, and a copy lines up like the rest.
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
      // With Alt a copy moves on and the other one stays: from then on that one is something to line up with.
      const ids = idsOf(appState), view = `${appState.scrollX} ${appState.scrollY} ${zoom} ${[...ids].join()}`;
      if (held.view !== view) { held.view = view; held.targets = targetsFor(appState, ids); }
      if (!held.targets.length || free(event, appState, held.copying)) { setGuides(EMPTY_GUIDES); return; }
      const dx = at.x - held.start.x, dy = at.y - held.start.y;
      const box = { ...held.box, left: held.box.left + dx, right: held.box.right + dx, top: held.box.top + dy, bottom: held.box.bottom + dy };
      const shift = snapShift(box, held.targets, zoom);
      if (shift.dx || shift.dy) {
        moveEvent(event, event.clientX + shift.dx * zoom, event.clientY + shift.dy * zoom);
      }
      show({ ...box, left: box.left + shift.dx, right: box.right + shift.dx, top: box.top + shift.dy, bottom: box.bottom + shift.dy }, held.targets, appState);
    };
    /** While something is drawn, the end that is pulled sticks to lines as well (and a line or arrow to level and upright). */
    const pull = (event, showLines) => {
      const appState = apiRef?.current?.getAppState?.() || {};
      if (drawing.tool === "text" || free(event, appState)) { hideHover(); return; }
      if (!drawing.moved && Math.hypot(event.clientX - drawing.down.x, event.clientY - drawing.down.y) < CLICK_PX) return;
      drawing.moved = true;
      const result = lineUp(event, drawing.tool, appState, drawing.from);
      if (!result) return;
      if (result.lines.length) moveEvent(event, result.clientX, result.clientY);
      if (showLines) display({ lines: result.lines, gaps: [] }, appState);
    };
    const onPointerDown = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (event.button !== 0 || !target?.closest(".excalidraw")) return;
      // Selection handles and interaction overlays receive pointer events too;
      // listening only for .layer-canvas misses those normal drag gestures.
      if (target.closest(UI_SELECTOR)) return;
      holdTextColumn(null);
      const appState = apiRef?.current?.getAppState?.() || {};
      const tool = appState.activeTool?.type;
      if (tool && tool !== "selection") {
        const kind = drawingTool(appState);
        if (!kind) return;
        if (drawing || event.isPrimary === false) { drawing = null; hideHover(); return; } // a second finger pans or zooms
        hover = null;
        hideHover();
        const result = kind === "sticky-note" || free(event, appState) || appState.editingTextElement ? null : lineUp(event, kind, appState);
        if (result?.lines.length) moveEvent(event, result.clientX, result.clientY);
        if (kind === "text" && result?.lines.some((line) => line.axis === "x")) holdTextColumn(result.x);
        const zoom = zoomOf(appState);
        drawing = { id: event.pointerId, tool: kind, down: { x: event.clientX, y: event.clientY }, from: clientToScene(event.clientX, event.clientY, root.querySelector(".excalidraw").getBoundingClientRect(), { ...appState, zoom }), moved: false };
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
      held = { start: pointerScene(event, appState, zoomOf(appState)), box: null, ids: null, targets: EMPTY_GUIDES, view: "", moving: false, copying: event.altKey };
    };
    const onPointerMove = (event) => {
      if (!dragging) {
        const target = event.target instanceof Element ? event.target : null;
        if (drawing) { if (event.pointerId === drawing.id) pull(event, true); return; }
        if (!target?.closest(".excalidraw") || target.closest(UI_SELECTOR)) { hover = null; hideHover(); return; }
        hover = { clientX: event.clientX, clientY: event.clientY, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey };
        scheduleHover();
        return;
      }
      if (event.pointerId !== activePointerId) return;
      stick(event);
    };
    const onPointerEnd = (event) => {
      if (drawing) {
        // Lines come back only after the next real pointer move, so they never show over a text editor that just opened.
        drawing = null;
        hover = null;
        hideHover();
      }
      if (event.pointerId === activePointerId) {
        clear();
      }
    };
    const onDrawEnd = (event) => { if (drawing?.moved && event.pointerId === drawing.id) pull(event, false); }; // it ends where it was shown
    const onKey = (event) => {
      if (event.key !== "Alt" || !hover) return;
      hover.altKey = event.type === "keydown";
      scheduleHover();
    };
    const onLeave = () => { hover = null; if (!dragging && !drawing) hideHover(); };
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, { passive: true, capture: true }); // before the editor hears it
    window.addEventListener("pointerup", onDrawEnd, true);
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
      window.removeEventListener("pointerup", onDrawEnd, true);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      clear();
    };
  }, [apiRef, canvasRootRef, canEdit, viewModeEnabled, textOnDots]);

  const dragSvg = guides.length ? (
    <svg className="sketchizi-alignment-guides" style={{ left: overlay.left, top: overlay.top, width: overlay.width, height: overlay.height }} viewBox={"0 0 " + Math.max(1, overlay.width) + " " + Math.max(1, overlay.height)} aria-hidden="true" focusable="false">
      {/* Keys must not contain the position: a moving guide would be removed and re-added on every pointer move, and each
          DOM insertion makes the browser re-evaluate the app-wide :has() rules. */}
      {guides.map(({ kind, down, at, from, to }, index) => (
        <path key={`${kind}-${index}`} data-guide-kind={kind} d={kind === "point" ? `M${from - TICK} ${at}h${2 * TICK}M${from} ${at - TICK}v${2 * TICK}` : kind === "gap"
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
    </div>
  );
}

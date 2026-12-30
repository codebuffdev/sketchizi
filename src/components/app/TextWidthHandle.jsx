import { useEffect, useRef, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { applyTextWrap } from "../../features/canvas/textFormatting.js";
import { measureTextBlock } from "../../features/canvas/containerAutoExpand/textMeasure.js";
import { MIN_FIXED_WIDTH, wrapTextToWidth } from "../../features/canvas/richText/wrapText.js";
import { measureFor } from "../../features/canvas/richText/paint.js";
import { textOf } from "../../features/canvas/richText/charModel.js";

/**
 * Right-edge width handle for a selected free text node.
 *   drag          -> Fixed-Width: the node keeps that width and wraps words to it
 *   double-click  -> back to Auto-Width: the node hugs its text again
 * New text nodes start in Auto-Width (autoResize), so nothing needs to be set up for that.
 */
export default function TextWidthHandle({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true }) {
  const [pos, setPos] = useState(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef(null);

  const targetOf = () => {
    const api = apiRef?.current;
    const state = api?.getAppState?.();
    if (!api || !state || state.editingTextElement || state.selectedElementsAreBeingDragged) return null;
    const ids = Object.entries(state.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id);
    if (ids.length !== 1) return null;
    const element = api.getSceneElements().find((item) => item.id === ids[0]);
    return element && element.type === "text" && !element.containerId && !element.isDeleted && !element.angle && !element.locked ? element : null;
  };

  const place = () => {
    const root = canvasRootRef?.current;
    const api = apiRef?.current;
    const element = canEdit ? targetOf() : null;
    if (!root || !api || !element) { setPos((prev) => (prev ? null : prev)); return; }
    const state = api.getAppState();
    const rect = (root.querySelector(".excalidraw") || root).getBoundingClientRect();
    const zoom = Number(state.zoom?.value ?? state.zoom) || 1;
    const x = rect.left + (element.x + element.width + (Number(state.scrollX) || 0)) * zoom + 8;
    const y = rect.top + (element.y + element.height / 2 + (Number(state.scrollY) || 0)) * zoom;
    const inside = x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
    const next = inside ? { x: Math.round(x), y: Math.round(y), fixed: element.autoResize === false } : null;
    setPos((prev) => (prev && next && prev.x === next.x && prev.y === next.y && prev.fixed === next.fixed ? prev : next));
  };
  const placeRef = useRef(place);
  placeRef.current = place;

  useEffect(() => {
    let frame = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; placeRef.current(); }); };
    const events = ["pointermove", "pointerup", "wheel", "keyup", "resize", "sketchizi:rich-changed"];
    events.forEach((name) => window.addEventListener(name, schedule, { passive: true }));
    schedule();
    return () => { if (frame) cancelAnimationFrame(frame); events.forEach((name) => window.removeEventListener(name, schedule)); };
  }, []);
  useEffect(() => { place(); }, [canvasRevision]);

  const commit = (element, patch, capture) => {
    const api = apiRef.current;
    const next = { ...element, ...patch, version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() };
    api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((item) => (item.id === element.id ? next : item)), captureUpdate: capture });
    return next;
  };

  const widthPatch = (element, width) => {
    const original = textOf(element);
    const wrapped = wrapTextToWidth(original, width, measureFor(element));
    const lines = wrapped.split("\n").length;
    return { autoResize: false, width, text: wrapped, originalText: original, height: lines * (Number(element.fontSize) || 20) * (Number(element.lineHeight) || 1.25) };
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    const element = targetOf();
    if (!element) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const zoom = Number(apiRef.current.getAppState().zoom?.value) || 1;
    dragRef.current = { id: element.id, startX: event.clientX, startWidth: element.width, zoom, moved: false };
    setDragging(true);
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const element = apiRef.current.getSceneElements().find((item) => item.id === drag.id);
    if (!element) return;
    const dx = (event.clientX - drag.startX) / drag.zoom;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    commit(element, widthPatch(element, Math.max(MIN_FIXED_WIDTH, drag.startWidth + dx)), CaptureUpdateAction.NEVER);
    place();
  };
  const onPointerUp = (event) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (!drag?.moved) return;
    const element = apiRef.current.getSceneElements().find((item) => item.id === drag.id);
    // One undo step for the whole drag.
    if (element) commit(element, {}, CaptureUpdateAction.IMMEDIATELY);
  };
  const onDoubleClick = (event) => {
    event.preventDefault();
    event.stopPropagation();
    const element = targetOf();
    if (!element) return;
    const auto = applyTextWrap(element, "auto", { measure: measureTextBlock });
    if (auto !== element) commit(element, { ...auto }, CaptureUpdateAction.IMMEDIATELY);
    place();
  };

  if (!pos) return null;
  return (
    <div className={`sk-width-handle${pos.fixed ? " is-fixed" : ""}${dragging ? " is-dragging" : ""}`} style={{ left: pos.x, top: pos.y }}
      role="separator" aria-orientation="vertical" aria-label={pos.fixed ? "Fixed width. Drag to resize, double-click for auto width" : "Auto width. Drag to set a fixed width"}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onDoubleClick={onDoubleClick}>
      <span className="sk-width-handle-tip">{pos.fixed ? "Fixed width · double-click for auto" : "Auto width · drag to wrap"}</span>
    </div>
  );
}

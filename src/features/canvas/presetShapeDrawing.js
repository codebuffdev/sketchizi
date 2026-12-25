import { resolveFreeDrawPreviewColor } from "./freeDrawEngine.js";
import { insertPresetShape, presetStyle } from "./presetShapeInsertion.js";
import { NOTE_MIN } from "./note/noteModel.js";
import { insertNote } from "./note/noteScene.js";
import { buildPresetSkeleton, presetDefaultSize, presetDragBox, presetKindOfTool, rigidShapeKind } from "./presetShapes.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CLICK_PX = 5; // a press that moves less than this is a click, not a drag
const DOUBLE_TAP_MS = 320;
const DASH = { dashed: (width) => `${8 + width} ${8 + width}`, dotted: (width) => `${1.5 + width} ${6 + width}` };

const isCanvas = (target) => target instanceof Element && Boolean(target.closest("canvas.excalidraw__canvas.interactive"));
const svgNode = (name, attributes) => {
  const node = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, String(value)));
  return node;
};

function toScene(state, clientX, clientY, snap) {
  const zoom = Number(state.zoom?.value) || 1;
  const x = (clientX - (Number(state.offsetLeft) || 0)) / zoom - (Number(state.scrollX) || 0);
  const y = (clientY - (Number(state.offsetTop) || 0)) / zoom - (Number(state.scrollY) || 0);
  const grid = snap && state.gridModeEnabled ? Number(state.gridSize) || 0 : 0;
  return grid ? { x: Math.round(x / grid) * grid, y: Math.round(y / grid) * grid } : { x, y };
}

/** Outline of one skeleton element as an SVG node, in scene coordinates. */
function outlineNode(element) {
  if (element.type === "ellipse") {
    return svgNode("ellipse", { cx: element.x + element.width / 2, cy: element.y + element.height / 2, rx: element.width / 2, ry: element.height / 2 });
  }
  if (element.type === "rectangle") {
    return svgNode("rect", { x: element.x, y: element.y, width: element.width, height: element.height, rx: Math.min(32, Math.min(element.width, element.height) / 4) });
  }
  if (element.type === "stickynote") return svgNode("rect", { x: element.x, y: element.y, width: element.width, height: element.height, rx: 6 });
  const points = element.points.map(([x, y]) => [element.x + x, element.y + y]);
  return svgNode("path", { d: `M${points.join(" L")} Z` });
}

/**
 * Triangle, hexagon, database, funnel and sticky note are drawn like every other shape: arm the tool, press, drag,
 * release. The drag is previewed on an overlay and the scene is written once, on release, so it is one undo step.
 * A plain click places a sticky note; for the shapes it does nothing, like Rectangle.
 */
export function attachPresetShapeDrawing(root, apiRef) {
  let session = null;
  let overlay = null;
  let frame = 0;
  let spaceHeld = false;

  const armedKind = () => presetKindOfTool(apiRef.current?.getAppState?.()?.activeTool);
  const stop = (event) => {
    event.preventDefault?.();
    event.stopPropagation?.();
    event.stopImmediatePropagation?.();
  };

  const end = () => {
    session = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    overlay?.remove();
    overlay = null;
  };

  const boxOf = ({ state, start, last }) => presetDragBox(start, toScene(state, last.clientX, last.clientY, !(last.ctrlKey || last.metaKey)), { square: last.shiftKey, fromCenter: last.altKey });

  const paint = () => {
    frame = 0;
    if (!session?.moved) return;
    const { state, kind } = session;
    const box = boxOf(session);
    const zoom = Number(state.zoom?.value) || 1;
    if (!overlay) {
      overlay = svgNode("svg", { class: "sketchizi-shape-preview", "aria-hidden": "true" });
      document.body.appendChild(overlay);
    }
    const style = presetStyle(kind, state);
    const group = svgNode("g", {
      transform: `translate(${Number(state.offsetLeft) || 0} ${Number(state.offsetTop) || 0}) scale(${zoom}) translate(${Number(state.scrollX) || 0} ${Number(state.scrollY) || 0})`,
      opacity: (style.opacity ?? 100) / 100, "stroke-linejoin": "round", "stroke-linecap": "round",
    });
    for (const element of buildPresetSkeleton(kind, { cx: box.x + box.width / 2, cy: box.y + box.height / 2, width: box.width, height: box.height })) {
      const look = { ...element, ...style };
      const node = outlineNode(element);
      const filled = look.backgroundColor && look.backgroundColor !== "transparent";
      node.setAttribute("stroke", resolveFreeDrawPreviewColor(look.strokeColor, state.theme));
      node.setAttribute("stroke-width", String(look.strokeWidth));
      if (DASH[look.strokeStyle]) node.setAttribute("stroke-dasharray", DASH[look.strokeStyle](look.strokeWidth));
      node.setAttribute("fill", !filled ? "none" : kind === "sticky-note" ? look.backgroundColor : resolveFreeDrawPreviewColor(look.backgroundColor, state.theme));
      if (filled && look.fillStyle !== "solid") node.setAttribute("fill-opacity", "0.35"); // patterns appear on release
      group.appendChild(node);
    }
    overlay.replaceChildren(group);
  };

  const onPointerDown = (event) => {
    if (session) { // a second finger pans or zooms: the first one was not drawing
      if (event.pointerId !== session.pointerId) end();
      return;
    }
    if (event.button !== 0 || event.isPrimary === false || spaceHeld || !isCanvas(event.target)) return;
    const kind = armedKind();
    if (!kind) return;
    const state = apiRef.current.getAppState();
    session = { kind, state, pointerId: event.pointerId, down: event, last: event, moved: false, start: toScene(state, event.clientX, event.clientY, !(event.ctrlKey || event.metaKey)) };
    // Excalidraw never sees this press, so give its container the focus: Delete and Ctrl+Z must act on the drawing.
    const container = event.target.closest(".excalidraw-container");
    if (container && !container.contains(document.activeElement)) container.focus?.({ preventScroll: true });
    try { event.target.setPointerCapture?.(event.pointerId); } catch { /* the window listeners still follow the pointer */ }
    stop(event);
  };

  const onPointerMove = (event) => {
    if (!session || event.pointerId !== session.pointerId) return;
    stop(event);
    if (armedKind() !== session.kind) { end(); return; } // Escape or another tool during the drag
    session.last = event;
    if (Math.hypot(event.clientX - session.down.clientX, event.clientY - session.down.clientY) >= CLICK_PX) session.moved = true;
    if (!frame) frame = requestAnimationFrame(paint);
  };

  const onPointerUp = (event) => {
    if (!session || event.pointerId !== session.pointerId) return;
    stop(event);
    session.last = event;
    const { kind, moved, start } = session;
    let box = moved ? boxOf(session) : null;
    const armed = armedKind() === kind;
    end();
    if (!armed) return;
    if (kind === "sticky-note") {
      const size = presetDefaultSize(kind);
      if (!box) box = { x: start.x - size.width / 2, y: start.y - size.height / 2, ...size };
      box = { ...box, width: Math.max(NOTE_MIN.width, box.width), height: Math.max(NOTE_MIN.height, box.height) };
      const { currentItemStickynoteBackgroundColor: color, activeTool } = apiRef.current.getAppState();
      insertNote(apiRef.current, { ...box, color }, { start, keepTool: Boolean(activeTool?.locked) });
      return;
    }
    if (!box) return;
    insertPresetShape(apiRef.current, kind, { ...box, width: Math.max(1, box.width), height: Math.max(1, box.height) }, start);
  };

  const onCancel = (event) => { if (session && (!event.pointerId || event.pointerId === session.pointerId)) end(); };
  const onKey = (event) => {
    if (event.code === "Space") spaceHeld = event.type === "keydown";
    else if (session && event.key === "Escape") end();
    else if (session?.moved && ["Shift", "Alt"].includes(event.key)) {
      const { clientX, clientY, ctrlKey, metaKey } = session.last;
      session.last = { clientX, clientY, ctrlKey, metaKey, shiftKey: event.shiftKey, altKey: event.altKey };
      if (!frame) frame = requestAnimationFrame(paint);
    }
  };
  const onBlur = () => { spaceHeld = false; end(); };

  root.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("pointercancel", onCancel, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("keyup", onKey, true);
  window.addEventListener("blur", onBlur);
  return () => {
    end();
    root.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("keyup", onKey, true);
    window.removeEventListener("blur", onBlur);
  };
}

/** The one selected element when it is a finished shape made of a line, else null. */
export function selectedRigidShape(api) {
  const ids = api?.getAppState?.()?.selectedElementIds || {};
  const selected = Object.keys(ids).filter((id) => ids[id]);
  if (selected.length !== 1) return null;
  const element = (api.getSceneElements?.() || []).find((item) => item.id === selected[0]);
  return rigidShapeKind(element) ? element : null;
}

/**
 * Excalidraw offers its line editor (point handles, double-click, Enter, "Edit line") for every line. A triangle must
 * not come apart, so while one is selected that editor is switched off; moving, resizing and rotating still work.
 */
export function attachRigidShapeGuard(root, api) {
  if (!api?.onChange || !api.updateScene) return () => {};
  let lastTapAt = 0;
  const unsubscribe = api.onChange((_elements, appState) => {
    const editorId = appState?.selectedLinearElement?.elementId;
    // While a line is drawn or a point of a real line is dragged this is not a finished shape: skip the lookup.
    const active = editorId && !appState.newElement && !appState.multiElement && !appState.selectedLinearElement.isDragging;
    const rigid = active && api.getSceneElements().find((item) => item.id === editorId);
    if (rigid && rigidShapeKind(rigid)) api.updateScene({ appState: { selectedLinearElement: null }, captureUpdate: "NEVER" });
    root.classList.toggle("has-rigid-shape", Boolean(selectedRigidShape(api)));
  });
  const block = (event) => {
    if (event.type === "keydown") {
      if (event.key !== "Enter" || !(event.target instanceof Element) || event.target.closest("input, textarea, select, button, [contenteditable='true']")) return;
    } else if (!isCanvas(event.target)) return;
    if (event.type === "touchstart") {
      const again = event.timeStamp - lastTapAt < DOUBLE_TAP_MS;
      lastTapAt = event.timeStamp;
      if (!again || event.touches.length !== 1) return;
    }
    if (!selectedRigidShape(api)) return;
    event.stopPropagation();
  };
  ["dblclick", "touchstart", "keydown"].forEach((type) => root.addEventListener(type, block, { capture: true, passive: true }));
  return () => {
    unsubscribe?.();
    root.classList.remove("has-rigid-shape");
    ["dblclick", "touchstart", "keydown"].forEach((type) => root.removeEventListener(type, block, true));
  };
}

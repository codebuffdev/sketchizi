import { applyDarkModeFilter } from "@excalidraw/common";
import { insertElements } from "./presetShapeInsertion.js";
import { buildStampSkeleton, nextStampNumber, stampCursor, stampKindOfTool, stampMarkColor } from "./stamps.js";
import { getStampColors } from "./stampColors.js";

/** Fill and mark of a stamp as the canvas shows them in this theme. */
export function stampLook(fill, dark) {
  const look = { fill, mark: stampMarkColor(fill) };
  return dark ? { fill: applyDarkModeFilter(look.fill), mark: applyDarkModeFilter(look.mark) } : look;
}

const isCanvas = (target) => target instanceof Element && Boolean(target.closest("canvas.excalidraw__canvas.interactive"));

/**
 * One click places the armed stamp, and the tool stays armed for the next one: a review needs several. Escape, V or any
 * other tool ends it. Each stamp is one undo step.
 */
export function attachStampPlacing(root, apiRef) {
  let press = null;
  let spaceHeld = false;
  let shown = "";
  const armedKind = () => stampKindOfTool(apiRef.current?.getAppState?.()?.activeTool);
  const stop = (event) => { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); };

  // The pointer carries the stamp. Set through a stylesheet variable, because Excalidraw resets the canvas cursor.
  const showCursor = () => {
    const kind = armedKind();
    const next = kind ? stampCursor(kind, { ...stampLook(getStampColors()[kind], apiRef.current.getAppState().theme === "dark"), number: kind === "number" ? nextStampNumber(apiRef.current.getSceneElements()) : 1 }) : "";
    if (next === shown) return;
    shown = next;
    root.style.setProperty("--sk-stamp-cursor", next || "auto");
    root.classList.toggle("sketchizi-stamp-armed", Boolean(next));
  };

  const onPointerDown = (event) => {
    if (press) { press = null; return; } // a second finger pans or zooms
    if (event.button !== 0 || event.isPrimary === false || spaceHeld || !isCanvas(event.target)) return;
    const kind = armedKind();
    if (!kind) return;
    press = { kind, pointerId: event.pointerId };
    const container = event.target.closest(".excalidraw-container");
    if (container && !container.contains(document.activeElement)) container.focus?.({ preventScroll: true });
    stop(event);
  };
  const onPointerUp = (event) => {
    if (!press || event.pointerId !== press.pointerId) return;
    const { kind } = press;
    press = null;
    stop(event);
    const api = apiRef.current;
    if (armedKind() !== kind) return;
    const state = api.getAppState();
    const zoom = Number(state.zoom?.value) || 1;
    const at = { x: (event.clientX - state.offsetLeft) / zoom - state.scrollX, y: (event.clientY - state.offsetTop) / zoom - state.scrollY };
    insertElements(api, buildStampSkeleton(kind, { cx: at.x, cy: at.y, number: nextStampNumber(api.getSceneElements()), fill: getStampColors()[kind] }), { start: at, keepTool: true });
    showCursor();
  };
  const onPointerMove = (event) => { if (event.pointerType !== "touch" && isCanvas(event.target)) showCursor(); };
  const onCancel = () => { press = null; };
  const onKey = (event) => { if (event.code === "Space") spaceHeld = event.type === "keydown"; requestAnimationFrame(showCursor); };
  const onBlur = () => { press = null; spaceHeld = false; };

  root.addEventListener("pointerdown", onPointerDown, true);
  root.addEventListener("pointermove", onPointerMove, true);
  window.addEventListener("pointerup", onPointerUp, true);
  window.addEventListener("pointercancel", onCancel, true);
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  window.addEventListener("blur", onBlur);
  return () => {
    root.removeEventListener("pointerdown", onPointerDown, true);
    root.removeEventListener("pointermove", onPointerMove, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
    window.removeEventListener("keydown", onKey);
    window.removeEventListener("keyup", onKey);
    window.removeEventListener("blur", onBlur);
    root.classList.remove("sketchizi-stamp-armed");
  };
}

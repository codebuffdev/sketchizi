/**
 * Auto-fade HUD while drawing.
 *
 * While the primary pointer is held down on the drawing canvas and has actually
 * moved (a drag: drawing a shape, dragging a connector, moving an element), the
 * root element gets `data-hud-drawing="true"`. `compact-hud.css` uses that
 * attribute to fade every floating HUD cluster to 8% opacity and make it
 * non-interactive. The attribute is removed on pointerup / pointercancel.
 *
 * It deliberately lives outside React: pointer streams are high-frequency and
 * the attribute is the only state anything needs, so no component re-renders.
 *
 * The HUD never fades when the gesture starts on a HUD control, a popover, or
 * while a modal is open, and a second finger (pinch/zoom) cancels the fade.
 */

export const HUD_DRAWING_ATTRIBUTE = "data-hud-drawing";
export const HUD_AUTO_FADE_STORAGE_KEY = "sketchizi.hud.autoFade";
export const HUD_DRAG_THRESHOLD_PX = 3;

/** Excalidraw's drawing surfaces (static + interactive canvas). */
const CANVAS_SELECTOR = ".excalidraw canvas, canvas.excalidraw__canvas";

/** Anything that is HUD chrome or an overlay: never starts a fade. */
const HUD_SELECTOR = [
  ".desktop-app-header",
  ".desktop-app-menu-trigger-floating",
  ".desktop-app-workspace-trigger",
  ".desktop-app-canvas-tabs-topbar",
  ".desktop-app-top-controls",
  ".sketchizi-tool-sidebar",
  ".sketchizi-tool-options-dock",
  ".sk-hud-dock",
  ".sk-frame-nav",
  ".sk-zen-ai-capsule",
  ".canvas-start-date-popover",
  ".sketchizi-header-grid-popover",
  "[role='dialog']",
  "[role='menu']",
].join(",");

/** An open modal blocks fading even if the pointer lands on the canvas. */
const MODAL_SELECTOR = "[role='dialog'][aria-modal='true'], .Modal, .startup-canvas-chooser";

/** An open HUD popover keeps the HUD fully visible, so it never fades under the user. */
const OPEN_POPOVER_SELECTOR = [
  ".canvas-start-date-popover",
  ".sketchizi-header-grid-popover",
  ".sk-map-popover",
  ".auth-account-menu",
  ".desktop-app-dropdown",
  ".sk-tool-opacity-popover",
  ".sk-tool-choice-menu",
  ".sk-tool-layer-menu",
].join(",");

export function isHudAutoFadeEnabled(storage) {
  try {
    return storage?.getItem?.(HUD_AUTO_FADE_STORAGE_KEY) !== "off";
  } catch {
    return true; // Storage blocked: stay on (the default).
  }
}

export function isCanvasPointerTarget(target, doc) {
  if (!target || typeof target.closest !== "function") return false;
  if (!target.closest(CANVAS_SELECTOR)) return false;
  if (target.closest(HUD_SELECTOR)) return false;
  if (doc?.querySelector?.(MODAL_SELECTOR)) return false;
  if (doc?.querySelector?.(OPEN_POPOVER_SELECTOR)) return false;
  return true;
}

/**
 * @param {{ doc?: Document, win?: Window, storage?: Storage, threshold?: number }} [options]
 * @returns {() => void} uninstall function
 */
export function installHudAutoFade({
  doc = typeof document === "undefined" ? null : document,
  win = typeof window === "undefined" ? null : window,
  storage = typeof localStorage === "undefined" ? null : localStorage,
  threshold = HUD_DRAG_THRESHOLD_PX,
} = {}) {
  if (!doc || !win || !doc.documentElement) return () => {};

  const root = doc.documentElement;
  let armed = null; // { id, x, y }
  let fading = false;

  const setFading = (next) => {
    if (fading === next) return;
    fading = next;
    if (next) root.setAttribute(HUD_DRAWING_ATTRIBUTE, "true");
    else root.removeAttribute(HUD_DRAWING_ATTRIBUTE);
  };
  const reset = () => {
    armed = null;
    setFading(false);
  };

  const onPointerDown = (event) => {
    if (armed) { reset(); return; } // second pointer = pinch/zoom, never fade
    if (!isHudAutoFadeEnabled(storage)) return;
    if (event.isPrimary === false) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!isCanvasPointerTarget(event.target, doc)) return;
    armed = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };

  const onPointerMove = (event) => {
    if (!armed || event.pointerId !== armed.id) return;
    if (event.pointerType === "mouse" && event.buttons === 0) { reset(); return; } // missed pointerup
    if (fading) return;
    if (Math.hypot(event.clientX - armed.x, event.clientY - armed.y) >= threshold) setFading(true);
  };

  const onPointerEnd = () => reset();
  const onVisibility = () => { if (doc.visibilityState === "hidden") reset(); };

  doc.addEventListener("pointerdown", onPointerDown, true);
  doc.addEventListener("pointermove", onPointerMove, true);
  win.addEventListener("pointerup", onPointerEnd, true);
  win.addEventListener("pointercancel", onPointerEnd, true);
  win.addEventListener("blur", onPointerEnd);
  win.addEventListener("contextmenu", onPointerEnd, true);
  doc.addEventListener("visibilitychange", onVisibility);

  return () => {
    doc.removeEventListener("pointerdown", onPointerDown, true);
    doc.removeEventListener("pointermove", onPointerMove, true);
    win.removeEventListener("pointerup", onPointerEnd, true);
    win.removeEventListener("pointercancel", onPointerEnd, true);
    win.removeEventListener("blur", onPointerEnd);
    win.removeEventListener("contextmenu", onPointerEnd, true);
    doc.removeEventListener("visibilitychange", onVisibility);
    reset();
  };
}

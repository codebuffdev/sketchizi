import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { CAMERA_DURATION_MS, easeInOutCubic, interpolateViewport } from "./frameModel.js";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function readView(api) {
  const state = api.getAppState();
  return {
    view: { zoom: Number(state.zoom?.value ?? state.zoom) || 1, scrollX: Number(state.scrollX) || 0, scrollY: Number(state.scrollY) || 0 },
    size: { width: Number(state.width) || 0, height: Number(state.height) || 0 },
  };
}

function applyView(api, view) {
  api.updateScene({
    appState: { scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } },
    captureUpdate: CaptureUpdateAction.NEVER, // camera moves never enter undo history
  });
}

/**
 * One camera per editor. `flyTo` glides from the live viewport to `target`
 * (ease-in-out cubic). A newer `flyTo` supersedes the old one silently; the
 * user grabbing the canvas (pointer / wheel) stops it where it is and reports
 * `onDone(false)`, so the camera never fights a hand.
 */
export function createCameraController(apiRef) {
  let raf = 0;
  let runId = 0;
  let detach = null;

  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (detach) detach();
    detach = null;
  };

  const flyTo = (target, { duration = CAMERA_DURATION_MS, onDone } = {}) => {
    const api = apiRef.current;
    if (!api || !target) return;
    stop();
    const id = ++runId;
    const { view: from, size } = readView(api);
    const ms = prefersReducedMotion() ? 0 : duration;
    if (ms <= 0 || !size.width || !size.height) {
      applyView(api, target);
      onDone?.(true);
      return;
    }

    const finish = (completed) => {
      if (id !== runId) return;
      stop();
      onDone?.(completed);
    };
    const interrupt = () => finish(false);
    window.addEventListener("pointerdown", interrupt, true);
    window.addEventListener("wheel", interrupt, { capture: true, passive: true });
    detach = () => {
      window.removeEventListener("pointerdown", interrupt, true);
      window.removeEventListener("wheel", interrupt, true);
    };

    let startedAt = null; // anchored to the first frame's timestamp, same clock as `now`
    const tick = (now) => {
      raf = 0;
      if (id !== runId) return;
      if (startedAt === null) startedAt = now;
      const t = Math.min(1, (now - startedAt) / ms);
      applyView(api, t >= 1 ? target : interpolateViewport(from, target, easeInOutCubic(t), size));
      if (t >= 1) finish(true);
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };

  return {
    flyTo,
    cancel: () => { runId += 1; stop(); },
  };
}

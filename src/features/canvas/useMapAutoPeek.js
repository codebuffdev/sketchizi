import { useCallback, useEffect, useRef, useState } from "react";
import { CAMERA_EVENT } from "./focalZoom.js";
import { MAP_PEEK_IDLE_MS, MAP_PEEK_SETTLE_MS, cameraMoved } from "./mapAutoPeek.js";

export { MAP_PEEK_IDLE_MS, MAP_PEEK_SETTLE_MS, cameraMoved };

const readCamera = (api) => {
  const state = api?.getAppState?.();
  return state ? { scrollX: state.scrollX || 0, scrollY: state.scrollY || 0, zoom: state.zoom } : null;
};

/**
 * Opens the Canvas Overview automatically while the user scrolls, pans or zooms
 * the canvas, and releases it once the camera has been still for MAP_PEEK_IDLE_MS,
 * so they never lose their place. Nothing is shown for an empty canvas.
 * Returns { peeking, dismiss }.
 */
export default function useMapAutoPeek({ apiRef, enabled = true }) {
  const [peeking, setPeeking] = useState(false);
  const idleTimerRef = useRef(0);
  const lastCameraRef = useRef(null);

  const clearIdle = useCallback(() => {
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = 0;
  }, []);

  const dismiss = useCallback(() => {
    clearIdle();
    setPeeking(false);
  }, [clearIdle]);

  useEffect(() => {
    if (!enabled) { dismiss(); return undefined; }

    let unsubscribe = null;
    let subscribedApi = null;
    let settledAt = 0;

    const hasContent = (api) => (api.getSceneElements?.() || []).some((el) => el && !el.isDeleted);

    const onCamera = () => {
      const api = apiRef.current;
      if (!api) return;
      const next = readCamera(api);
      const moved = cameraMoved(lastCameraRef.current, next);
      lastCameraRef.current = next;
      if (!moved || Date.now() < settledAt || !hasContent(api)) return;
      setPeeking(true);
      clearIdle();
      idleTimerRef.current = window.setTimeout(() => {
        idleTimerRef.current = 0;
        setPeeking(false);
      }, MAP_PEEK_IDLE_MS);
    };

    // The Excalidraw API object is replaced when a canvas tab remounts, so
    // re-check it periodically and re-subscribe to whichever instance is live.
    const attach = () => {
      const api = apiRef.current;
      if (api === subscribedApi) return;
      if (typeof unsubscribe === "function") unsubscribe();
      unsubscribe = null;
      subscribedApi = api || null;
      lastCameraRef.current = readCamera(api);
      settledAt = Date.now() + MAP_PEEK_SETTLE_MS;
      dismiss();
      if (api?.onScrollChange) unsubscribe = api.onScrollChange(onCamera);
    };

    attach();
    const watchdog = window.setInterval(attach, 500);
    // Zoom buttons / shortcuts and wheel gestures: belt and braces for builds
    // where onScrollChange is missing or coalesced.
    window.addEventListener(CAMERA_EVENT, onCamera);

    return () => {
      window.clearInterval(watchdog);
      window.removeEventListener(CAMERA_EVENT, onCamera);
      if (typeof unsubscribe === "function") unsubscribe();
      clearIdle();
    };
  }, [apiRef, enabled, clearIdle, dismiss]);

  return { peeking, dismiss };
}

import { useCallback, useEffect, useRef, useState } from "react";
import { viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";

/**
 * A dock tool that waits for one click on the canvas (Table, Comment). It is armed through the
 * "sketchizi:activate-tool" event; the click calls `onPlace(scenePoint)` and disarms it. Escape or another tool also
 * disarm it. Returns [armed, disarm]. The whole gesture is kept from Excalidraw, whose trailing pointerup would take the focus from what opens.
 */
export function useClickToPlace({ toolId, apiRef, canvasRootRef, canvasRevision, enabled, onPlace }) {
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  armedRef.current = armed;
  const onPlaceRef = useRef(onPlace);
  onPlaceRef.current = onPlace;

  const disarm = useCallback(() => {
    if (!armedRef.current) return;
    armedRef.current = false;
    setArmed(false);
    window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool", { detail: { tool: toolId } }));
  }, [toolId]);

  useEffect(() => {
    const onActivate = (event) => {
      const on = enabled && String(event.detail?.tool || "").toLowerCase() === toolId;
      if (on) apiRef.current?.setActiveTool?.({ type: "selection" });
      setArmed(on);
    };
    const onClear = (event) => { if (event.detail?.tool !== toolId) setArmed(false); };
    window.addEventListener("sketchizi:activate-tool", onActivate);
    window.addEventListener("sketchizi:clear-custom-tool", onClear);
    return () => {
      window.removeEventListener("sketchizi:activate-tool", onActivate);
      window.removeEventListener("sketchizi:clear-custom-tool", onClear);
    };
  }, [apiRef, enabled, toolId]);

  useEffect(() => {
    const type = armed && apiRef.current?.getAppState?.()?.activeTool?.type;
    if (armed && (!enabled || (type && type !== "selection"))) disarm();
  }, [armed, enabled, canvasRevision, apiRef, disarm]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!armed || !root) return undefined;
    root.classList.add("sketchizi-place-tool-armed");
    const releaseEscape = closeOnEscape(disarm);
    return () => { root.classList.remove("sketchizi-place-tool-armed"); releaseEscape(); };
  }, [armed, canvasRootRef, disarm]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    let press = null;
    let swallowUntil = 0;
    const types = ["pointerdown", "pointerup", "mousedown", "mouseup", "click"];
    const handle = (event) => {
      if (!(event.target instanceof HTMLCanvasElement) || event.button > 0) return;
      if (event.type === "pointerdown" && armedRef.current) {
        press = event.isPrimary === false || press ? null : event.pointerId; // two fingers pan or zoom
        if (press === null) return;
      } else if (press === null && performance.now() > swallowUntil) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      if (event.type !== "pointerup" || event.pointerId !== press) return;
      press = null;
      swallowUntil = performance.now() + 80; // the mouse events of this click
      const state = apiRef.current?.getAppState?.();
      if (!armedRef.current || !state) return;
      disarm();
      onPlaceRef.current(viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, state));
    };
    types.forEach((type) => root.addEventListener(type, handle, true));
    return () => types.forEach((type) => root.removeEventListener(type, handle, true));
  }, [apiRef, canvasRootRef, disarm]);

  return [armed, disarm];
}

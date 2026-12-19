import { useEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { getBoardFrames } from "./frameModel.js";
import { applyStrayMoves, clientToScene, isCreatingTool, isFrameElement, planFrameRestore, planStrayMoves, pointInFrames, restoreFrames } from "./frameContainment.js";

const SETTLE_MS = 150;
const TOAST_COOLDOWN_MS = 1800;

/**
 * Storyboards keep content inside frames and keep their frames: refuse to start creating outside one, and move any element
 * that still ends up wholly outside back into the nearest frame. Inactive while presenting / view-only.
 */
export default function useFrameContainment({ apiRef, apiReady, activeCanvasId, canEdit, presenting, showToast }) {
  const toastRef = useRef({ at: 0 });
  const notify = (message) => {
    const now = Date.now();
    if (now - toastRef.current.at < TOAST_COOLDOWN_MS) return;
    toastRef.current.at = now;
    showToast?.(message);
  };

  useEffect(() => {
    const api = apiRef.current;
    if (!apiReady || !canEdit || presenting || !api?.getAppState) return undefined;

    const framesNow = () => getBoardFrames(api.getSceneElements());

    // 1) Pointer guard: a creating tool pressed outside every frame does nothing.
    const refuse = (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      notify("Work inside a frame — storyboards keep everything within frames");
    };
    const onCanvasPress = (event) => {
      const target = event.target;
      if (!(target instanceof HTMLCanvasElement) || !target.classList.contains("interactive")) return; // UI chrome is never blocked
      if (event.button !== 0) return; // pan / context menu
      const frames = framesNow();
      if (!frames.length) return;
      const state = api.getAppState();
      const isDoubleClick = event.type === "dblclick"; // selection tool: double-click on empty canvas starts text
      if (!isDoubleClick && !isCreatingTool(state.activeTool?.type)) return;
      if (pointInFrames(frames, clientToScene(state, event.clientX, event.clientY))) return;
      refuse(event);
    };
    document.addEventListener("pointerdown", onCanvasPress, true);
    document.addEventListener("dblclick", onCanvasPress, true);

    // 2) Frame guard: a bulk delete clears content but never the frames; the last frame never goes.
    let knownAlive = new Set(api.getSceneElementsIncludingDeleted().filter((el) => isFrameElement(el) && !el.isDeleted).map((el) => el.id));
    let guarding = false;
    const guardFrames = () => {
      if (guarding) return;
      const all = api.getSceneElementsIncludingDeleted();
      const { restoreIds, reason } = planFrameRestore(knownAlive, all);
      if (restoreIds.size) {
        guarding = true;
        queueMicrotask(() => {
          try {
            api.updateScene({ elements: restoreFrames(api.getSceneElementsIncludingDeleted(), restoreIds), captureUpdate: CaptureUpdateAction.NEVER });
          } finally { guarding = false; }
        });
        notify(reason === "last" ? "A storyboard needs at least one frame — its content was cleared" : "Frames stay — only their content was deleted");
        for (const id of restoreIds) knownAlive.add(id);
        return;
      }
      knownAlive = new Set(all.filter((el) => isFrameElement(el) && !el.isDeleted).map((el) => el.id));
    };

    // 3) Settle pass: once nothing is being dragged / drawn / typed, pull strays back in.
    let pointerDown = false;
    let timer = 0;
    const settle = () => {
      timer = 0;
      if (pointerDown) return;
      const state = api.getAppState();
      if (state.newElement || state.editingTextElement || state.draggingElement || state.resizingElement || state.multiElement) return;
      const frames = framesNow();
      const all = api.getSceneElementsIncludingDeleted();
      const moves = planStrayMoves(all, frames);
      if (!moves.size) return;
      api.updateScene({ elements: applyStrayMoves(all, moves), captureUpdate: CaptureUpdateAction.NEVER });
      notify("Moved back inside the frame");
    };
    const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(settle, SETTLE_MS); };
    const onDown = () => { pointerDown = true; };
    const onUp = () => { pointerDown = false; schedule(); };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    const unsubscribeSettle = api.onChange?.(schedule);
    const unsubscribeGuard = api.onChange?.(guardFrames);
    schedule(); // catch strays already in a loaded scene

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("pointerdown", onCanvasPress, true);
      document.removeEventListener("dblclick", onCanvasPress, true);
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      if (typeof unsubscribeSettle === "function") unsubscribeSettle();
      if (typeof unsubscribeGuard === "function") unsubscribeGuard();
    };
    // notify only touches refs + showToast, so it is intentionally not a dependency
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiRef, apiReady, activeCanvasId, canEdit, presenting, showToast]);
}

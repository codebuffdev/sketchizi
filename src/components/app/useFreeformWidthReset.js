import { useEffect } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { clientToScene } from "../../features/canvas/alignmentGuides.js";
import { measureTextBlock } from "../../features/canvas/containerAutoExpand/textMeasure.js";
import { hitSideHandle, naturalWidthPatch } from "../../features/canvas/spatialText/freeformTextWidth.js";

/**
 * Double-clicking the left/right side handle of a selected Freeform Text element returns it to its natural
 * (auto) width. Dragging the handles (fixed width, reflow) and corner scaling are Excalidraw-native.
 * Runs in the capture phase so Excalidraw's own double-click (open text editor) does not also fire.
 */
export default function useFreeformWidthReset(apiRef, canvasRootRef, enabled = true) {
  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root || !enabled) return undefined;
    const onDoubleClick = (event) => {
      const api = apiRef.current;
      const appState = api?.getAppState?.();
      if (!api || !appState || appState.editingTextElement) return;
      const selectedIds = Object.keys(appState.selectedElementIds || {}).filter((id) => appState.selectedElementIds[id]);
      if (selectedIds.length !== 1) return;
      const elements = api.getSceneElements?.() || [];
      const element = elements.find((e) => e.id === selectedIds[0]);
      const viewport = root.querySelector(".excalidraw");
      if (!element || !viewport) return;
      const point = clientToScene(event.clientX, event.clientY, viewport.getBoundingClientRect(), appState);
      const side = hitSideHandle(element, point, point.zoom);
      if (!side) return;
      event.preventDefault();
      event.stopPropagation();
      const patch = naturalWidthPatch(element, side, measureTextBlock);
      const now = Date.now();
      api.updateScene({
        elements: api.getSceneElementsIncludingDeleted().map((e) => (e.id === element.id
          ? { ...e, ...patch, version: (Number(e.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now }
          : e)),
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    };
    root.addEventListener("dblclick", onDoubleClick, true);
    return () => root.removeEventListener("dblclick", onDoubleClick, true);
  }, [apiRef, canvasRootRef, enabled]);
}

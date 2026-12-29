import { useCallback, useMemo, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { applyIconStyleToSelection, readTargetStyle, resolveIconTargets } from "./iconCanvasAdapter.js";
import { iconBarState } from "./iconBarModel.js";

/**
 * The icons of the selection for the options bar: `icons` (those that take a color), what the bar shows for them, and
 * `apply({ kind, patch, others })`. `patch(style, customData)` gives the change for one icon, or null to leave it alone;
 * `others` are the shapes selected along with them (see commitIconStylePlan).
 */
export function useIconAppearance({ apiRef, selectedElements, canvasRevision }) {
  const api = apiRef?.current;
  const icons = useMemo(
    () => resolveIconTargets(selectedElements || []).map((target) => target.element),
    // canvasRevision changes whenever the scene does, keeping the shown values live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedElements, canvasRevision],
  );
  const state = iconBarState(icons, icons.length ? api?.getFiles?.() || {} : {});

  // Styling is asynchronous, and dragging in the color picker asks faster than it can answer: only the latest request
  // of each kind waits, and each starts from the icons as they are by then.
  const queueRef = useRef({ running: false, waiting: new Map() });
  const apply = useCallback(async ({ kind, patch, others = null }) => {
    const queue = queueRef.current;
    const ids = new Set(icons.map((element) => element.id));
    queue.waiting.delete(kind);
    queue.waiting.set(kind, { ids, patch, others });
    if (queue.running) return;
    queue.running = true;
    try {
      while (queue.waiting.size) {
        const [nextKind, request] = queue.waiting.entries().next().value;
        queue.waiting.delete(nextKind);
        const live = apiRef?.current;
        if (!live) return;
        await applyIconStyleToSelection({
          api: live,
          selectedElements: (live.getSceneElements?.() || []).filter((element) => request.ids.has(element.id)),
          style: (target) => {
            const style = readTargetStyle(target);
            const change = request.patch(style, target.element.customData);
            return change && { ...style, ...change };
          },
          others: request.others,
          captureUpdate: CaptureUpdateAction.IMMEDIATELY, neverCapture: CaptureUpdateAction.NEVER,
        });
      }
    } finally { queue.running = false; }
  }, [apiRef, icons]);

  return { icons, ...state, apply };
}

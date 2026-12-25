import { useEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { getBoardFrames, numberNewFrames } from "./frameModel.js";

/**
 * A frame drawn, copied or pasted here gets the next number. Only what this person adds: an added frame is being drawn or
 * is selected, unlike the frames of a file that opens or of someone else in the room.
 */
export default function useFrameNumbers({ apiRef, apiReady, activeCanvasId, canEdit, onFirstFrame }) {
  const firstRef = useRef(onFirstFrame);
  firstRef.current = onFirstFrame;
  useEffect(() => {
    const api = apiRef.current;
    if (!apiReady || !canEdit || !api?.onChange) return undefined;
    // With the deleted ones: a frame that undo or redo brings back is not new.
    const known = new Set(api.getSceneElementsIncludingDeleted().filter((element) => element.type === "frame").map((element) => element.id));
    const drawn = new Set();
    let frame = 0;
    const check = () => {
      frame = 0;
      const state = api.getAppState();
      if (state.newElement?.type === "frame") drawn.add(state.newElement.id);
      if (state.newElement || state.cursorButton === "down") return; // still drawing or dragging the copy
      const all = api.getSceneElementsIncludingDeleted();
      const unknown = all.filter((element) => element.type === "frame" && !known.has(element.id));
      if (!unknown.length) return;
      const added = new Set(unknown.filter(({ id, isDeleted }) => !isDeleted && (drawn.has(id) || state.selectedElementIds?.[id])).map(({ id }) => id));
      const first = drawn.size > 0 && getBoardFrames(all).every(({ id }) => added.has(id));
      for (const { id } of unknown) known.add(id);
      if (!added.size) return;
      const elements = numberNewFrames(all, added);
      // Not a step of its own: one undo takes the frame away again.
      if (elements !== all) api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
      if (first) firstRef.current?.(getBoardFrames(elements)[0]?.name || "Frame 1");
    };
    const schedule = (_elements, state) => {
      if (state?.newElement?.type === "frame") drawn.add(state.newElement.id);
      if (!frame) frame = requestAnimationFrame(check);
    };
    const unsubscribe = api.onChange(schedule);
    return () => { if (frame) cancelAnimationFrame(frame); if (typeof unsubscribe === "function") unsubscribe(); };
  }, [apiRef, apiReady, activeCanvasId, canEdit]);
}

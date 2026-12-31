import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { applyAlignmentToSelection, notesToTidy } from "../../utils/alignElements.js";
import { outerBox } from "./dragSnap.js";
import { showElements } from "./showElements.js";

const LAYOUTS = new Set(["horizontal", "vertical", "square", "rectangle", "color"]);

/** Arranges the selection (or `ids`) in one undo step. A layout can take more room than the pile did: when part of it is out of view, the view follows. */
export function arrangeScene(api, layout, ids = Object.entries(api?.getAppState?.()?.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id)) {
  if (!applyAlignmentToSelection(api, layout, { ids, captureUpdate: CaptureUpdateAction.IMMEDIATELY })) return false;
  if (!LAYOUTS.has(layout)) return true;
  const wanted = new Set(ids);
  const arranged = api.getSceneElements().filter((element) => wanted.has(element.id));
  const { scrollX, scrollY, zoom, width, height } = api.getAppState();
  const scale = Number(zoom?.value) || 1;
  const outside = arranged.map(outerBox).some(({ left, right, top, bottom }) => left + scrollX < 0 || top + scrollY < 0
    || (right + scrollX) * scale > width || (bottom + scrollY) * scale > height);
  if (outside) showElements(api, arranged);
  return true;
}

export const tidyNotes = (api, layout) => arrangeScene(api, layout, notesToTidy(api));

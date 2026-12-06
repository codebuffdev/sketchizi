/**
 * Excalidraw scene writes shared by every spatial variant: Duplicate, Delete, Bring to Front and the
 * toolbar's "patch the committed element" path. Each call is exactly ONE history entry
 * (CaptureUpdateAction.IMMEDIATELY), which is the unit of undo for toolbar formatting.
 */
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { bringToFront, cloneForDuplicate, markDeleted } from "./elementOps.js";
import { getSpatialVariant } from "./spatialTextModel.js";
import { readMarkdownBox, getMarkdownBoxGeometry } from "../markdownBox/markdownBoxModel.js";
import { updateMarkdownBox } from "../markdownBox/markdownBoxScene.js";
import { readCodeBlock } from "../codeBlock/codeBlockModel.js";
import { getCodeBlockGeometry } from "../codeBlock/codeBlockLayout.js";
import { updateCodeBlock } from "../codeBlock/codeBlockScene.js";
import { applyCodeToolbarPatch } from "../codeBlock/codeToolbarModel.js";

const allElements = (api) => api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];

export function duplicateSpatialElement(api, element) {
  const copy = cloneForDuplicate(element);
  api.updateScene({
    elements: [...allElements(api), copy],
    appState: { selectedElementIds: { [copy.id]: true } },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return copy;
}

export function deleteSpatialElement(api, element) {
  api.updateScene({
    elements: allElements(api).map((el) => (el.id === element.id ? markDeleted(el) : el)),
    appState: { selectedElementIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

export function bringSpatialElementToFront(api, element) {
  const { elements, changed } = bringToFront(allElements(api), element.id);
  if (!changed) return false;
  api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  return true;
}

/**
 * Apply a toolbar patch to a COMMITTED markdown / sticky / code element. Bitmap variants re-render from their
 * customData; the element keeps its position and its user resize (scale).
 */
export async function patchSpatialElement(api, element, patch) {
  const variant = getSpatialVariant(element);
  if (variant === "markdown" || variant === "sticky") {
    const data = readMarkdownBox(element);
    const { scale } = getMarkdownBoxGeometry(element, data);
    await updateMarkdownBox(api, element.id, { ...data, ...patch, box: undefined }, { scale });
    return true;
  }
  if (variant === "code") {
    const data = readCodeBlock(element);
    const { scale } = getCodeBlockGeometry(element, data);
    // A font-size change reflows the card, so the natural-size floor is dropped; other patches keep the user's size.
    const next = applyCodeToolbarPatch(data, patch);
    updateCodeBlock(api, element.id, next, { scale });
    return true;
  }
  return false;
}

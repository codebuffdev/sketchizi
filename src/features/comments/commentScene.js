import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import { COMMENT_KEY, commentElement, commentOf } from "./commentModel.js";

// Undo is for the drawing: Ctrl+Z after an answer must not take the answer away.
const write = (api, elements) => api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });

export function addComment(api, message) {
  const [element] = restoreElements([commentElement(message)], null);
  write(api, [...api.getSceneElementsIncludingDeleted(), element]);
  return commentOf(element).threadId;
}

function change(api, matches, patch) {
  write(api, api.getSceneElementsIncludingDeleted().map((element) => (!element.isDeleted && matches(element)
    ? { ...element, ...patch(element), version: element.version + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() }
    : element)));
}

export const setThreadResolved = (api, elementId, resolved) => change(api, (element) => element.id === elementId,
  (element) => ({ customData: { ...element.customData, [COMMENT_KEY]: { ...commentOf(element), resolved } } }));
export const deleteThread = (api, threadId) => change(api, (element) => commentOf(element)?.threadId === threadId, () => ({ isDeleted: true }));
export const deleteMessage = (api, elementId) => change(api, (element) => element.id === elementId, () => ({ isDeleted: true }));

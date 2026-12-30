// Arrow-key nudges as undo steps.
//
// Excalidraw moves the selection on an arrow key by mutating the elements in place, without scheduling a history
// capture. The move is then absorbed into the scene snapshot by the next non-capturing update: Ctrl+Z after a nudge
// undoes whatever came before it (often the shape's creation), and redo brings that back without the nudge.
// Right after Excalidraw applied the nudge (same keydown, once it bubbles out of the canvas) the moved elements are
// handed back as fresh objects with a capture, which makes each nudge one undo step, like a drag. Fresh objects are
// needed because the history store detects changes by object identity, and in-place mutation keeps the old ones.

import { readConnectorBindings } from "./connectorBinding.js";

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

/** Pure: did Excalidraw just nudge the selection with this keydown? */
export function isNudgeKeyDown(event, appState) {
  if (!event || !ARROW_KEYS.has(event.key)) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  // Excalidraw calls preventDefault when it moves the selection; any other arrow press is not a nudge.
  if (!event.defaultPrevented) return false;
  const target = event.target;
  if (target?.isContentEditable || /^(input|textarea|select)$/i.test(String(target?.tagName || ""))) return false;
  // Only keys Excalidraw itself handled: focus inside the canvas container.
  if (target?.closest && !target.closest(".excalidraw")) return false;
  if (!appState || appState.editingTextElement || appState.selectedLinearElement?.isEditing) return false;
  return Object.values(appState.selectedElementIds || {}).some(Boolean);
}

/** Pure: ids a nudge moves: the selection, its bound labels/arrows, and arrows bound to it. */
export function nudgedElementIds(elements, selectedElementIds) {
  const ids = new Set(Object.keys(selectedElementIds || {}).filter((id) => selectedElementIds[id]));
  for (const element of elements) {
    if (!ids.has(element.id)) continue;
    for (const bound of element.boundElements || []) ids.add(bound.id);
  }
  for (const element of elements) {
    const { start, end } = readConnectorBindings(element);
    if ([element.startBinding, element.endBinding, start, end].some((binding) => ids.has(binding?.elementId)) || ids.has(element.containerId)) ids.add(element.id);
  }
  return ids;
}

/** Pure: the scene with the nudged elements replaced by fresh copies (same content, new version). */
export function withFreshCopies(elements, ids) {
  return elements.map((element) => (ids.has(element.id)
    ? { ...element, version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) }
    : element));
}

export function attachNudgeHistory(getApi, win = globalThis.window) {
  if (!win?.addEventListener) return () => {};
  // Bubble phase on window: runs after Excalidraw's own keydown handler on its container has moved the elements.
  const onKeyDown = (event) => {
    const api = getApi();
    const appState = api?.getAppState?.();
    if (!api?.updateScene || !isNudgeKeyDown(event, appState)) return;
    const elements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
    const ids = nudgedElementIds(elements, appState.selectedElementIds);
    if (!ids.size) return;
    api.updateScene({ elements: withFreshCopies(elements, ids), captureUpdate: "IMMEDIATELY" });
  };
  win.addEventListener("keydown", onKeyDown);
  return () => win.removeEventListener("keydown", onKeyDown);
}

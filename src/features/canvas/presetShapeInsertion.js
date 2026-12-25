import { CaptureUpdateAction, restoreElements } from "@excalidraw/excalidraw";
import { convertToExcalidrawElements } from "./convertElements.js";
import { paperColor } from "./note/noteModel.js";
import { buildPresetSkeleton } from "./presetShapes.js";
import { withoutNoteDates } from "./stickyNoteFlow.js";

const newGroupId = () => `grp-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`}`;

/** The dock's look for the next shape. A sticky note has its own: the paper color that was chosen last. */
export function presetStyle(kind, appState = {}) {
  if (kind === "sticky-note") return { backgroundColor: paperColor(appState.currentItemStickynoteBackgroundColor) };
  const number = (value, fallback) => (Number.isFinite(Number(value ?? NaN)) ? Number(value) : fallback);
  return {
    strokeColor: appState.currentItemStrokeColor || "#1e1e1e",
    backgroundColor: appState.currentItemBackgroundColor || "transparent",
    fillStyle: appState.currentItemFillStyle || "solid",
    strokeWidth: number(appState.currentItemStrokeWidth, 2),
    strokeStyle: appState.currentItemStrokeStyle || "solid",
    roughness: number(appState.currentItemRoughness, 1),
    opacity: number(appState.currentItemOpacity, 100),
  };
}

const isFrame = (element) => element?.type === "frame" || element?.type === "magicframe";
const frameAt = (elements, { x, y }) => elements.findLast((element) => isFrame(element) && !element.isDeleted && !element.locked
  && x >= element.x && x <= element.x + element.width && y >= element.y && y <= element.y + element.height) || null;

/**
 * Add a preset shape filling `box` (scene coordinates) as real, selected elements: one undo step. Like any shape, it
 * belongs to the frame it was started in (`start`). Returns the added elements, or [].
 */
export function insertPresetShape(api, kind, box, start = box) {
  if (!api?.updateScene || !api.getSceneElements) return [];
  const appState = api.getAppState?.() || {};
  const style = presetStyle(kind, appState);
  const skeleton = buildPresetSkeleton(kind, { cx: box.x + box.width / 2, cy: box.y + box.height / 2, width: box.width, height: box.height })
    .map((element) => ({ ...element, ...style }));
  return insertElements(api, skeleton, { start, keepTool: Boolean(appState.activeTool?.locked) });
}

/** Add skeleton elements as one undo step; several of them form a group. `keepTool` leaves the tool armed and selects nothing. */
export function insertElements(api, skeleton, { start, keepTool = false }) {
  if (!skeleton.length) return [];
  const scene = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements();
  const frame = frameAt(scene, start);
  const groupId = skeleton.length > 1 ? newGroupId() : null;
  const converted = convertToExcalidrawElements(skeleton)
    .map((element) => ({ ...element, ...(groupId ? { groupIds: [groupId] } : {}), frameId: frame?.id ?? null }));
  const inserted = withoutNoteDates(restoreElements(converted, null, { deleteInvisibleElements: true }));
  if (!inserted.length) return [];

  const selectable = inserted.filter((element) => element.type !== "text" || !element.containerId);
  const at = frame ? scene.indexOf(frame) : scene.length; // a frame comes after its content
  api.updateScene({
    elements: [...scene.slice(0, at), ...inserted, ...scene.slice(at)],
    appState: keepTool ? {} : { selectedElementIds: Object.fromEntries(selectable.map((element) => [element.id, true])), selectedGroupIds: groupId ? { [groupId]: true } : {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  if (!keepTool) api.setActiveTool?.({ type: "selection" });
  return inserted;
}

/**
 * Give keyboard focus to the visible canvas. Excalidraw only handles its shortcuts (Delete, arrows, Ctrl+Z, Enter to
 * edit a label) while focus is inside its container, so after inserting and selecting a shape from UI chrome the
 * canvas must take focus or those keys silently do nothing.
 */
export function focusVisibleCanvas(doc = globalThis.document) {
  const containers = [...(doc?.querySelectorAll?.(".excalidraw.excalidraw-container") || [])];
  const target = containers.find((node) => node.offsetParent !== null || node.getClientRects?.().length) || containers[0];
  target?.focus?.({ preventScroll: true });
  return Boolean(target);
}

import { elementsVersionKey } from "../canvas/elementsVersionKey.js";

// When to write the open tabs to IndexedDB. Every write copies the scene of every tab, so it should follow edits
// closely but not every pan and zoom. All rules here only choose *when* to write: the in-memory tabs are always
// current, and leaving the page writes them whatever is pending.

export const EDIT_SAVE_DELAY_MS = 450;
// Losing a crash's last seconds of panning costs nothing but the camera position.
export const VIEW_SAVE_DELAY_MS = 3000;
// A save that falls due while the pointer is dragging waits for the release, but not longer than this.
export const GESTURE_SAVE_MAX_WAIT_MS = 4000;

/** What a snapshot contains besides the camera. Two equal keys mean that only pan / zoom changed in between. */
export function snapshotContent(tabId, snapshot, dirty) {
  const { scrollX: _x, scrollY: _y, zoom: _zoom, ...appState } = snapshot.appState || {};
  return {
    refs: [snapshot.metadata, snapshot.extensions, snapshot.file, snapshot.fileSceneSignature],
    key: JSON.stringify([
      tabId, Boolean(dirty), elementsVersionKey(snapshot.elements), Object.keys(snapshot.files || {}).length,
      appState, snapshot.format, snapshot.fileDirty, snapshot.cloudDetached, snapshot.cloudSession,
      snapshot.cloudSaveState, snapshot.cloudDocumentName, snapshot.toolStylePresets, snapshot.systemDesign,
    ]),
  };
}

export function isViewOnlyChange(previous, next) {
  return Boolean(previous) && previous.key === next.key && previous.refs.every((ref, index) => ref === next.refs[index]);
}

/**
 * How a change affects the scheduled write: "keep" the one already due (it will pick up the newest tabs),
 * or (re)schedule it "soon" / "later". A camera change never postpones the write of an edit.
 */
export function planTabSave({ viewOnly, savePending, pendingKind }) {
  if (!viewOnly) return "soon";
  return savePending && pendingKind !== "view" ? "keep" : "later";
}

export const shouldWaitForGesture = ({ gestureActive, unsavedSince, now }) => Boolean(gestureActive) && now - unsavedSince < GESTURE_SAVE_MAX_WAIT_MS;

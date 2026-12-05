import { putCachedFiles } from "./binaryFileCache.js";
import { withTabModeExtension } from "./cloudTabMode.js";
const EMPTY_CANVAS_MESSAGE = "This canvas is empty. Add at least one element before saving to Cloud Workspace.";

// Excalidraw appState contains runtime-only values (for example, collaborators
// is a Map). Persist only the stable, JSON-safe presentation settings.
export function sanitizeCloudAppState(appState = {}) {
  const safe = {};
  if (typeof appState.viewBackgroundColor === "string") safe.viewBackgroundColor = appState.viewBackgroundColor;
  // Rich canvas notes are document data, not transient editor state. Preserve their
  // sanitized, JSON-safe records in the same appState payload as the Excalidraw scene.
  if (Array.isArray(appState.sketchiziRichTextBoxes)) {
    safe.sketchiziRichTextBoxes = appState.sketchiziRichTextBoxes
      .filter((box) => box && typeof box.id === "string")
      .map((box) => ({
        id: box.id, x: Number(box.x) || 0, y: Number(box.y) || 0,
        width: Math.max(210, Math.min(720, Number(box.width) || 320)),
        fontStyle: box.fontStyle === "sketch" ? "sketch" : "sans",
        accent: ["open", "emerald", "amber", "sky"].includes(box.accent) ? box.accent : "open",
        html: typeof box.html === "string" ? box.html : "",
        text: typeof box.text === "string" ? box.text : "",
      }));
  }
  if (Number.isFinite(appState.scrollX)) safe.scrollX = appState.scrollX;
  if (Number.isFinite(appState.scrollY)) safe.scrollY = appState.scrollY;
  const zoom = Number(appState.zoom?.value ?? appState.zoom);
  if (Number.isFinite(zoom) && zoom > 0) safe.zoom = { value: zoom };
  if (typeof appState.gridModeEnabled === "boolean") safe.gridModeEnabled = appState.gridModeEnabled;
  if (Number.isFinite(appState.currentItemFontFamily)) safe.currentItemFontFamily = appState.currentItemFontFamily;
  if (Number.isFinite(appState.gridSize)) safe.gridSize = appState.gridSize;
  if (Number.isFinite(appState.gridStep)) safe.gridStep = appState.gridStep;
  return safe;
}

// Exact UTF-8 size of the serialized payload; stored on the record's metadata so the
// workspace list can show sizes without fetching canvas payloads.
export function measureCloudPayloadBytes(payload) {
  const text = JSON.stringify(payload);
  return typeof Blob === "function" ? new Blob([text]).size : new TextEncoder().encode(text).length;
}

export function createCloudDocument({
  api,
  elements,
  appState,
  metadata = {},
  allowEmpty = false,
  tab = null,
}) {
  if (!api) throw new Error("The editor is not ready to save this drawing.");

  const sourceElements = Array.isArray(elements)
    ? elements
    : (api.getSceneElements?.() || []);
  const liveElements = sourceElements.filter((element) => element && !element.isDeleted);

  const sourceAppState = appState || api.getAppState?.() || {};
  const hasRichNotes = Array.isArray(sourceAppState.sketchiziRichTextBoxes)
    && sourceAppState.sketchiziRichTextBoxes.some((note) => note && typeof note.id === "string" && String(note.text || "").trim());
  if (!allowEmpty && liveElements.length === 0 && !hasRichNotes) {
    throw new Error(EMPTY_CANVAS_MESSAGE);
  }

  const availableFiles = api.getFiles?.() || {};
  const referencedFileIds = new Set(
    liveElements
      .map((element) => element.fileId)
      .filter((fileId) => typeof fileId === "string" && fileId.length > 0),
  );
  const files = {};
  for (const fileId of referencedFileIds) {
    if (Object.prototype.hasOwnProperty.call(availableFiles, fileId)) {
      files[fileId] = availableFiles[fileId];
    }
  }

  // Keep the local binary cache warm so reopening this diagram is instant.
  putCachedFiles(files).catch(() => {});

  const savedElements = liveElements.map((element) =>
    element.type === "image" && files[element.fileId] && element.status !== "saved"
      ? { ...element, status: "saved" }
      : element);
  const savedAppState = sanitizeCloudAppState(appState || api.getAppState?.() || {});
  let sizeBytes;
  try { sizeBytes = measureCloudPayloadBytes({ elements: savedElements, appState: savedAppState, files }); } catch { /* size is informational */ }

  return {
    elements: savedElements,
    appState: savedAppState,
    files,
    metadata: { ...(metadata.metadata || {}), ...(sizeBytes !== undefined ? { sizeBytes } : {}) },
    // `tab` lets the document remember it was authored as a Storyboards board (see cloudTabMode.js).
    extensions: withTabModeExtension(metadata.extensions || {}, tab),
    format: metadata.format || "excalidraw",
  };
}

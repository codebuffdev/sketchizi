import { getCachedFileSync, putCachedFiles } from "./binaryFileCache.js";
import { withTabModeExtension, isThinkingTab, isMarkdownTab, isNetworkTab } from "./cloudTabMode.js";
const EMPTY_CANVAS_MESSAGE = "This canvas is empty. Add at least one element before saving to Saved Files.";

// Excalidraw appState contains runtime-only values (for example, collaborators
// is a Map). Persist only the stable, JSON-safe presentation settings.
export function sanitizeCloudAppState(appState = {}) {
  const safe = {};
  if (typeof appState.viewBackgroundColor === "string") safe.viewBackgroundColor = appState.viewBackgroundColor;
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

/** The binary files the live elements use. */
function referencedFiles(liveElements, availableFiles) {
  const files = {};
  for (const { fileId } of liveElements) {
    if (typeof fileId === "string" && fileId && Object.prototype.hasOwnProperty.call(availableFiles, fileId)) files[fileId] = availableFiles[fileId];
  }
  return files;
}

/** Keep the local binary cache warm, so reopening the diagram is instant and an image outlives a page closed before its save. */
export function cacheSceneFiles(elements, availableFiles = {}) {
  const files = referencedFiles((elements || []).filter((element) => element && !element.isDeleted), availableFiles);
  // This runs on every edit: write an image once, not each time.
  const uncached = Object.entries(files).filter(([id, file]) => getCachedFileSync(id)?.dataURL !== file?.dataURL);
  putCachedFiles(Object.fromEntries(uncached)).catch(() => {});
}

export function createCloudDocument({
  api,
  elements,
  files: availableFiles,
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

  // A Thinking Board, Markdown or Network tab keeps its content on the tab (a Markdown page can have a drawing as well), so an empty Excalidraw scene is expected, not an error.
  if (isThinkingTab(tab) || isMarkdownTab(tab) || isNetworkTab(tab)) allowEmpty = true;

  if (!allowEmpty && liveElements.length === 0) {
    throw new Error(EMPTY_CANVAS_MESSAGE);
  }

  const files = referencedFiles(liveElements, availableFiles || api.getFiles?.() || {});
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

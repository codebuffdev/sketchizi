import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearEmergencyBackup,
  clearSketch,
  loadEmergencyBackup,
  loadSketch,
  saveEmergencyBackup,
  saveSketch,
  withDocumentMetadata,
} from "../../persistence";
import { logger } from "../../logging/logger";
import { serializeDrawing } from "../../fileSystem.js";
import { withTabModeExtension } from "../workspace/cloudTabMode.js";
import { documentWithoutPages } from "../workspace/pagesToFrames.js";
import { isContentTab } from "../workspace/tabContent.js";
import { flushOpenEditors } from "../../hooks/useFlushOnLeave.js";
import { downloadFilename } from "../workspace/diagramSize.js";
import { resolveLiveSketchSnapshot } from "./resolveLiveSketchSnapshot.js";

export const LOCAL_AUTOSAVE_INTERVAL_MS = 10_000;

export function useSketchPersistence({ apiRef, documentMetadataRef, commitCanvasTabs, getActiveTab }) {
  const [savedSketch, setSavedSketch] = useState(null);
  const [sketchReady, setSketchReady] = useState(false);
  const [storageError, setStorageError] = useState(null);
  const [saveStatus, setSaveStatus] = useState({ state: "restoring", lastSavedAt: null, error: null, emergencySaved: false });
  const saveTimerRef = useRef(null);
  const saveRequestRef = useRef(Promise.resolve());
  const saveRevisionRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    loadSketch().then((stored) => {
      if (cancelled) return;
      const record = documentWithoutPages(stored);
      logger.debug("Local sketch restored", { category: "persistence", hasSavedSketch: Boolean(record) });
      if (documentMetadataRef) {
        documentMetadataRef.current = {
          metadata: record?.metadata || {},
          extensions: record?.extensions || {},
          format: record?.format || "excalidraw",
        };
      }
      setSavedSketch(record);
      setStorageError(null);
      setSaveStatus(record
        ? { state: "saved", lastSavedAt: Number(record.savedAt) || null, error: null, emergencySaved: false }
        : { state: "ready", lastSavedAt: null, error: null, emergencySaved: false });
      setSketchReady(true);
    }).catch((error) => {
      if (cancelled) return;
      const emergency = documentWithoutPages(loadEmergencyBackup());
      if (documentMetadataRef) {
        documentMetadataRef.current = {
          metadata: emergency?.metadata || {},
          extensions: emergency?.extensions || {},
          format: emergency?.format || "excalidraw",
        };
      }
      logger.warn("Local sketch restore failed", { category: "persistence", errorKind: error?.kind || "unavailable", emergencyBackupAvailable: Boolean(emergency) });
      setSavedSketch(emergency || null);
      const restoreError = { kind: error?.kind || "unavailable", message: error?.message || "Local storage is unavailable.", emergencySaved: Boolean(emergency) };
      setStorageError(restoreError);
      setSaveStatus({ state: "error", lastSavedAt: Number(emergency?.savedAt) || null, error: restoreError.message, emergencySaved: Boolean(emergency) });
      setSketchReady(true);
    });
    return () => {
      cancelled = true;
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const persistSketchNow = useCallback((payload, revision = saveRevisionRef.current) => {
    if (!payload) return Promise.resolve(false);
    if (revision === saveRevisionRef.current) {
      setSaveStatus((current) => ({ ...current, state: "saving", error: null }));
    }
    const durablePayload = withDocumentMetadata(payload, documentMetadataRef?.current || {});
    saveRequestRef.current = saveRequestRef.current
      .catch(() => {})
      .then(() => saveSketch(durablePayload))
      .then(() => commitCanvasTabs?.())
      .then(() => {
        logger.debug("Local sketch saved", { category: "persistence" });
        clearEmergencyBackup();
        setStorageError(null);
        const savedAt = Date.now();
        if (revision === saveRevisionRef.current && !saveTimerRef.current) {
          setSaveStatus({ state: "saved", lastSavedAt: savedAt, error: null, emergencySaved: false });
        } else if (revision < saveRevisionRef.current) {
          setSaveStatus((current) => ({ ...current, state: "pending", error: null }));
        }
        return true;
      })
      .catch((error) => {
        const emergencySaved = saveEmergencyBackup(durablePayload);
        logger.error("Local sketch save failed", error, { category: "persistence", errorKind: error?.kind || "write", emergencyBackupSaved: emergencySaved });
        const message = error?.message || "Unable to save the sketch locally.";
        // Don't let a failed older snapshot briefly override the status of a
        // newer queued save. The latest revision owns the visible error state.
        if (revision === saveRevisionRef.current) {
          setStorageError({
            kind: error?.kind || "write",
            message,
            emergencySaved,
          });
          setSaveStatus((current) => ({ ...current, state: "error", error: message, emergencySaved }));
        }
        return false;
      });
    return saveRequestRef.current;
  }, [documentMetadataRef, commitCanvasTabs]);

  const queueSketchSave = useCallback((elements, appState) => {
    if (!sketchReady || !apiRef.current) return;
    ++saveRevisionRef.current;
    // Already pending and error-free: return the same object so React skips the render. A fresh object here
    // re-rendered the whole App on every scene change (every pointer sample of a drag).
    setSaveStatus((current) => (current.state === "pending" && !current.error ? current : { ...current, state: "pending", error: null }));
    // Start one 10-second window on the first edit. Further edits update the
    // live editor snapshot but do not keep postponing the autosave indefinitely.
    if (saveTimerRef.current) return;
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      const api = apiRef.current;
      const live = resolveLiveSketchSnapshot(api, elements, appState);
      const files = api?.getFiles?.() || {};
      const latestRevision = saveRevisionRef.current;
      persistSketchNow({
        elements: live.elements, appState: live.appState, files,
        metadata: documentMetadataRef?.current?.metadata || {},
        extensions: documentMetadataRef?.current?.extensions || {},
        format: documentMetadataRef?.current?.format || "excalidraw",
      }, latestRevision);
    }, LOCAL_AUTOSAVE_INTERVAL_MS);
  }, [apiRef, documentMetadataRef, persistSketchNow, sketchReady]);

  const resetLocalSketch = useCallback(() => {
    // A previous save may still be in flight even after its debounce timer
    // has been cancelled. Enqueue the clear behind that write so an old
    // document cannot reappear after starting a new one.
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const revision = ++saveRevisionRef.current;
    saveRequestRef.current = saveRequestRef.current.catch(() => {}).then(async () => {
      await clearSketch();
      clearEmergencyBackup();
      if (revision === saveRevisionRef.current) {
        setStorageError(null);
        setSaveStatus({ state: "ready", lastSavedAt: null, error: null, emergencySaved: false });
      }
      return true;
    }).catch((error) => {
      if (revision === saveRevisionRef.current) {
        const message = error?.message || "Unable to clear the previous local drawing.";
        setStorageError({ kind: "write", message, emergencySaved: false });
        setSaveStatus({ state: "error", lastSavedAt: null, error: message, emergencySaved: false });
      }
      return false;
    });
    return saveRequestRef.current;
  }, []);

  const retryLocalSave = useCallback(() => {
    const api = apiRef.current;
    if (!api) return Promise.resolve(false);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const revision = ++saveRevisionRef.current;
    const result = persistSketchNow({
      elements: api.getSceneElements(),
      appState: api.getAppState(),
      files: api.getFiles?.() || {},
      metadata: documentMetadataRef?.current?.metadata || {},
      extensions: documentMetadataRef?.current?.extensions || {},
      format: documentMetadataRef?.current?.format || "excalidraw",
    }, revision);
    return result;
  }, [apiRef, documentMetadataRef, persistSketchNow]);

  const downloadRecoveryBackup = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    flushOpenEditors();
    const metadata = documentMetadataRef?.current || {};
    const tab = getActiveTab?.() || null;
    const extensions = withTabModeExtension(metadata.extensions || {}, tab);
    // Only Sketchizi's own format has room for a tab that is not a drawing.
    const format = metadata.format === "sketchizi" || isContentTab(tab) ? "sketchizi" : "excalidraw";
    const text = serializeDrawing({
      format,
      metadata: metadata.metadata || {},
      extensions,
      elements: api.getSceneElementsIncludingDeleted?.() || api.getSceneElements(),
      appState: api.getAppState(),
      files: api.getFiles?.() || {},
    });
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `sketchizi-recovery-${new Date().toISOString().replace(/[:.]/g, "-")}.${format === "sketchizi" ? "sketchizi" : "excalidraw"}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [apiRef, documentMetadataRef, getActiveTab]);

  // One-click download of the active chapter as `<slugified-name>.sketchizi.json` (same scene payload as the
  // recovery backup, so it re-opens with Sketchizi metadata/extensions intact).
  const downloadCanvasFile = useCallback((name) => {
    const api = apiRef.current;
    if (!api) return false;
    flushOpenEditors();
    const metadata = documentMetadataRef?.current || {};
    const text = serializeDrawing({
      format: "sketchizi",
      metadata: metadata.metadata || {},
      extensions: withTabModeExtension(metadata.extensions || {}, getActiveTab?.() || null),
      elements: api.getSceneElementsIncludingDeleted?.() || api.getSceneElements(),
      appState: api.getAppState(),
      files: api.getFiles?.() || {},
    });
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = downloadFilename(name);
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  }, [apiRef, documentMetadataRef, getActiveTab]);

  return {
    savedSketch,
    setSavedSketch,
    sketchReady,
    storageError,
    setStorageError,
    saveStatus,
    saveTimerRef,
    queueSketchSave,
    persistSketchNow,
    retryLocalSave,
    resetLocalSketch,
    downloadRecoveryBackup,
    downloadCanvasFile,
  };
}

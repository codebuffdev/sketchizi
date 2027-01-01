import { hasUnsavedCloudState, isCloudBehind } from "../features/workspace/startupTabs.js";
import { hasSavedView, showOpenedDrawing } from "../features/canvas/showElements.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushOpenEditors } from "./useFlushOnLeave.js";
import { useSketchPersistence } from "../features/persistence/useSketchPersistence";
import { createOnce, mayBeMade } from "../features/workspace/createKey.js";
import { isOnlySettling, openedScene } from "../features/workspace/openedScene.js";
import { createRevisionRegistry, createSceneFingerprinter, sceneFingerprint, isRevisionConflict, classifyConflict } from "../features/workspace/cloudSaveGuard.js";
import { isRetryableSaveError, nextRetryDelayMs } from "../features/workspace/syncView.js";
import { useChapterNavigation, buildChapterEditorUrl } from "../features/workspace/useChapterNavigation.js";
import { forgetCloudLink, isDeadCloudLink, readCloudLink } from "../features/workspace/cloudLink.js";
import { workspaceClient, workspaceTransport } from "../features/workspace/workspaceClient.js";
import { getOfflineLayer } from "../features/offline/runtime.js";
import { mergeScenes, describeMerge, sameScene } from "../features/offline/sceneMerge.js";
import { sameContent } from "../features/offline/contentMerge.js";
import { isContentTab } from "../features/workspace/tabContent.js";
import { sceneOfTab } from "../features/workspace/tabScene.js";
import { ownerOf } from "../features/workspace/diagramOwnership.js";
import { resolveRemoteTarget } from "../services/storage/storageTargets.js";
import { useStorageTarget } from "../services/storage/useStorageTarget.js";
import { cacheSceneFiles, createCloudDocument, sanitizeCloudAppState } from "../features/workspace/cloudDocument.js";
import { resolveCloudTabMode, tabPatchForMode, withTabModeExtension } from "../features/workspace/cloudTabMode.js";
import { saveCanvasTabs } from "../persistence.js";
import { hasCloudSceneChange, allowsEmptyCloudSave, isActiveCloudSession, resolveCloudLoadTarget } from "../features/workspace/cloudSavePolicy.js";
import { chapterActivityStore } from "../features/canvas/chapterActivity.js";
import { readCloudFile } from "../features/workspace/cloudFileTab.js";
import { normalizeCloudDiagramResponse } from "../features/workspace/cloudDiagramPayload.js";
import { restoreElements, CaptureUpdateAction } from "@excalidraw/excalidraw";
import { measureCloudPayloadBytes } from "../features/workspace/cloudDocument.js";
import { inspectCloudPayload } from "../features/workspace/cloudPayloadPolicy.js";
import { optimizeEmbeddedImages } from "../features/workspace/cloudImageOptimizer.js";
import { formatBytes, resolveCloudLimitBytes } from "../features/canvas/imageImport/imageSizePolicy.js";
import { isAtDiagramLimit } from "../features/workspace/diagramLimit.js";
import { hydrateFilesSync, hydrateMissingFromCache } from "../features/workspace/binaryFileCache.js";
import { recordWorkspaceItemOpened } from "../features/workspace/workspacePresentation.js";

/**
 * Document persistence & recovery: IndexedDB/local autosave (useSketchPersistence),
 * cloud save queue, revision/conflict bookkeeping, cloud load + page-hide flush,
 * and chapter navigation for the open cloud diagram.
 *
 * Moved verbatim out of App.jsx; declaration order (and therefore effect order) is unchanged.
 */
const SETTLE_MS = 8000; // how long closing a file waits for its last save

export function useDocumentPersistence({
  activeCanvasIdRef,
  apiReady,
  apiRef,
  canvasTabsReady,
  canvasTabsRef,
  commitCanvasTabs,
  setCanvasTabs,
  setCurrentFileRef,
  showToast,
} = {}) {
  // useFileManager is declared after this hook (it consumes queueSketchSave, resetLocalSketch
  // and setSavedSketch from here). App assigns this ref right after calling useFileManager;
  // both values are referentially stable (a useRef and a useCallback with []), so reading
  // them through the ref is equivalent to the original late-bound closure capture.
  const fileManagerBridgeRef = useRef({ currentFileRef: { current: null }, getCurrentFileSceneSignature: null });

  const documentMetadataRef = useRef({ metadata: {}, extensions: {}, format: "excalidraw" });
  const getActiveTab = useCallback(() => canvasTabsRef?.current?.find((tab) => tab.id === activeCanvasIdRef?.current) || null, [activeCanvasIdRef, canvasTabsRef]);
  const persistence = useSketchPersistence({ apiRef, documentMetadataRef, commitCanvasTabs, getActiveTab });
  const { savedSketch, setSavedSketch, sketchReady, storageError, setStorageError, saveStatus, saveTimerRef, queueSketchSave: queueLocalSketchSave, persistSketchNow, retryLocalSave, resetLocalSketch, downloadRecoveryBackup, downloadCanvasFile } = persistence;
  // The file this page was opened for. It is read once: the link leaves the address as soon as the file is in its tab.
  const [{ diagramId: cloudDiagramId, projectId: cloudProjectId }] = useState(() => readCloudLink());
  const failedLinkTabIdRef = useRef("");
  const cloudSessionRef = useRef({ active: false, diagramId: "", projectId: "", revision: null, name: "" });
  const cloudSaveTimerRef = useRef(null);
  // Automatic retry after a transport failure (tunnel/container down, offline). Backoff resets on success.
  const cloudRetryTimerRef = useRef(null);
  const cloudRetryAttemptRef = useRef(0);
  const retryCloudSaveRef = useRef(null);
  const cloudSaveQueueRef = useRef(Promise.resolve());
  const cloudFlushImmediatelyRef = useRef(false);
  // The debounced save that is waiting for its timer, and the edit that is not yet safe in the outbox or on the server.
  const waitingCloudSaveRef = useRef(null);
  const unsafeCloudEditRef = useRef(null);
  const cloudLoadStartedRef = useRef(false);
  // The file that is on its way for a tab: { tabId, answer }. The editor is a new one after every change of tab, and the
  // load goes on through that; it ends only when the file is in its tab, cannot be had, or the tab is closed.
  const cloudLoadRef = useRef(null);
  const cloudHydrationPendingTabIdRef = useRef("");

  // Id of the canvas tab whose cloud document is still being restored. onChange is ignored only for that tab.
  const cloudRestoringTabIdRef = useRef("");
  const cloudDetachedRef = useRef(false);
  const [cloudDetached, setCloudDetached] = useState(false);
  const cloudSceneReadyRef = useRef(false);
  const [cloudSaveState, setCloudSaveState] = useState({ state: cloudDiagramId ? "loading" : "inactive", error: "" });
  const cloudManualSaveRequestedRef = useRef(false);
  const [cloudDocumentName, setCloudDocumentName] = useState("Cloud diagram");
  const cloudRevisionRegistryRef = useRef(null);
  if (!cloudRevisionRegistryRef.current) cloudRevisionRegistryRef.current = createRevisionRegistry();

  // diagramId -> { saved, queued }: structural fingerprints of the last saved / in-flight scene.
  const cloudFingerprintsRef = useRef(new Map());
  const [fingerprintScene] = useState(createSceneFingerprinter);
  const [cloudConflictDismissed, setCloudConflictDismissed] = useState(false);
  const cloudSaveStateRef = useRef(cloudSaveState);
  cloudSaveStateRef.current = cloudSaveState;

  // Sibling chapters of the open cloud diagram (null unless the project has 2+ chapters).
  const chapterNav = useChapterNavigation({
    enabled: Boolean(cloudSessionRef.current.active && !cloudDetached),
    projectId: cloudSessionRef.current.projectId || cloudProjectId,
    diagramId: cloudSessionRef.current.diagramId || cloudDiagramId,
  });
  const [cloudSaveDialogOpen, setCloudSaveDialogOpen] = useState(false);
  // Deferred compression prompt for local -> cloud migration (see saveDrawingToCloud).
  const [cloudOptimizePrompt, setCloudOptimizePrompt] = useState(null);
  const cloudOptimizeResolverRef = useRef(null);
  const cloudOptimizeAbortRef = useRef(null);
  const askCloudOptimize = useCallback((details) => new Promise((resolve) => {
    cloudOptimizeResolverRef.current = resolve;
    setCloudOptimizePrompt({ ...details, busy: false });
  }), []);
  const closeCloudOptimize = useCallback(() => {
    cloudOptimizeResolverRef.current = null;
    cloudOptimizeAbortRef.current = null;
    setCloudOptimizePrompt(null);
  }, []);
  const confirmCloudOptimize = useCallback(() => {
    setCloudOptimizePrompt((current) => (current ? { ...current, busy: true } : current));
    cloudOptimizeResolverRef.current?.("shrink");
  }, []);
  const keepCloudLocalOnly = useCallback(() => {
    if (cloudOptimizeAbortRef.current) { cloudOptimizeAbortRef.current.abort(); return; }
    cloudOptimizeResolverRef.current?.("local");
    closeCloudOptimize();
  }, [closeCloudOptimize]);

  useEffect(() => {
    const detachCloudDocument = () => {
      cloudDetachedRef.current = true;
      cloudManualSaveRequestedRef.current = false;
      setCloudDetached(true);
      cloudSceneReadyRef.current = false;
      if (cloudSaveTimerRef.current) {
        window.clearTimeout(cloudSaveTimerRef.current);
        cloudSaveTimerRef.current = null;
      }
      unsafeCloudEditRef.current = null;
      cloudSessionRef.current = { active: false, diagramId: "", projectId: "", revision: null, name: "" };
      cloudFlushImmediatelyRef.current = false;
      setCloudSaveState({ state: "inactive", error: "" });
    };
    window.addEventListener("sketchizi:detach-cloud-document", detachCloudDocument);
    return () => window.removeEventListener("sketchizi:detach-cloud-document", detachCloudDocument);
  }, []);

  const saveDrawingToCloud = useCallback(async ({ projectId, name }) => {
    const api = apiRef.current;
    if (!api?.getSceneElements) throw new Error("The editor is not ready to save this drawing.");
    const limits = await workspaceClient.getLimits();
    if (isAtDiagramLimit(limits) && !mayBeMade(`tab:${activeCanvasIdRef.current}`)) {
      throw new Error("Your Saved Files diagram limit has been reached. Delete a cloud diagram before saving another.");
    }
    const activeTab = () => canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current) || null;
    let document = createCloudDocument({
      api,
      metadata: documentMetadataRef.current,
      tab: activeTab(),
    });
    // Pre-upload inspection: local canvases hold full-resolution images, so the role limit
    // (4 MB admin / 2 MB standard, plan-configurable) is checked here, once, before the upload.
    const maxBytes = resolveCloudLimitBytes(limits);
    const report = inspectCloudPayload({ document, totalBytes: measureCloudPayloadBytes(document), maxBytes });
    if (report.exceeds) {
      const names = new Map(report.images.map((image) => [image.id, image]));
      const decision = await askCloudOptimize({
        totalBytes: report.totalBytes,
        maxBytes,
        isAdmin: Boolean(limits?.admin),
        feasible: report.plan.feasible,
        images: (report.plan.feasible ? report.plan.targets : report.images.slice(0, 5)).map((item) => names.get(item.id) || item),
      });
      if (decision !== "shrink") {
        // Keep Local Only: nothing was uploaded and the full-resolution diagram stays in local storage.
        closeCloudOptimize();
        setCloudSaveDialogOpen(false);
        showToast("Kept local only — the full-resolution diagram was not uploaded", "info");
        return;
      }
      const controller = new AbortController();
      cloudOptimizeAbortRef.current = controller;
      try {
        await optimizeEmbeddedImages({
          api,
          targets: report.plan.targets,
          signal: controller.signal,
          onProgress: (index, total) => setCloudOptimizePrompt((current) => (current ? { ...current, progress: `${index + 1}/${total}` } : current)),
        });
      } catch (cause) {
        closeCloudOptimize();
        if (cause?.name === "AbortError") {
          setCloudSaveDialogOpen(false);
          showToast("Kept local only — the full-resolution diagram was not uploaded", "info");
          return;
        }
        throw cause;
      }
      closeCloudOptimize();
      document = createCloudDocument({ api, metadata: documentMetadataRef.current, tab: activeTab() });
      const optimizedBytes = measureCloudPayloadBytes(document);
      if (optimizedBytes > maxBytes) {
        throw new Error(`After optimizing, this drawing is still ${formatBytes(optimizedBytes)}, above the ${formatBytes(maxBytes)} Saved Files limit. Remove some content or keep it local only.`);
      }
      showToast(`Optimized images: ${formatBytes(report.totalBytes)} → ${formatBytes(optimizedBytes)}`, "success");
    }
    const localActivityId = activeCanvasIdRef.current;
    const result = await createOnce(`tab:${localActivityId}`, (clientId) => workspaceClient.createDiagram({
      clientId,
      projectId,
      name: name.trim(),
      format: document.format,
      document: { ...document, activityHistory: chapterActivityStore.historyForSave(localActivityId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(localActivityId) },
    }));
    const diagram = result?.diagram || result;
    if (!diagram?.id) throw new Error("Saved Files did not return the saved diagram ID.");
    chapterActivityStore.adopt(localActivityId, diagram.id);
    chapterActivityStore.mergeServer(diagram.id, diagram);
    setCloudSaveDialogOpen(false);
    showToast("Saved to Saved Files", "success");
    cloudSessionRef.current = { active: true, diagramId: diagram.id, projectId, revision: diagram.revision ?? result?.revision ?? 0, name: diagram.name || name.trim() };
    cloudSceneReadyRef.current = true;
    cloudDetachedRef.current = false;
    setCloudDetached(false);
    setCloudDocumentName(cloudSessionRef.current.name);
    setCloudSaveState({ state: "saved", error: "" });
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("editor", "1");
    window.history.replaceState(window.history.state, "", nextUrl.pathname + nextUrl.search + nextUrl.hash);
    const activeApi = apiRef.current;
    const sceneElements = activeApi?.getSceneElementsIncludingDeleted?.() || activeApi?.getSceneElements?.() || [];
    const sceneAppState = activeApi?.getAppState?.() || {};
    const activeSnapshot = {
      elements: sceneElements,
      appState: sceneAppState, files: activeApi?.getFiles?.() || {},
      systemDesign: activeApi?.systemDesignWorkspace?.getTabState?.(activeCanvasIdRef.current),
      metadata: documentMetadataRef.current?.metadata || {}, extensions: documentMetadataRef.current?.extensions || {},
      format: documentMetadataRef.current?.format || "excalidraw", file: fileManagerBridgeRef.current.currentFileRef.current || null,
      fileSceneSignature: fileManagerBridgeRef.current.getCurrentFileSceneSignature?.() || null,
      cloudSession: { ...cloudSessionRef.current }, cloudDetached: false,
      cloudSaveState: { state: "saved", error: "" }, cloudDocumentName: diagram.name || name.trim(),
    };
    const updatedTabs = canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current ? { ...tab, snapshot: activeSnapshot, dirty: false } : tab);
    canvasTabsRef.current = updatedTabs;
    setCanvasTabs(updatedTabs);
    saveCanvasTabs(updatedTabs).catch(() => {});
  }, [showToast, askCloudOptimize, closeCloudOptimize]);

  // Thinking Board edits never touch the Excalidraw scene, so the scene-driven autosave above never fires for
  // them. This saves the board (carried in document.extensions) to the active cloud session, debounced.
  const thinkingSaveTimerRef = useRef(null);
  const waitingTabContentSaveRef = useRef(null);
  // Content that reached a tab from the cloud. The open editor holds its own copy and has to be told.
  const [incomingContent, setIncomingContent] = useState(null);
  /** The drawing of a tab as it is now: from the canvas while the tab is open. */
  const sceneOf = useCallback((tab) => sceneOfTab(tab, tab?.id === activeCanvasIdRef.current ? apiRef.current : null), [activeCanvasIdRef, apiRef]);
  const showTabContent = useCallback((tabId, document, localDocument = null) => {
    const before = canvasTabsRef.current.find((tab) => tab.id === tabId);
    if (!before) return;
    const elements = restoreElements(document.elements || [], null, { repairBindings: true });
    const newDrawing = !sameScene(elements, sceneOf(before).elements);
    const newContent = !localDocument || !sameContent(document.extensions, localDocument.extensions);
    if (!newDrawing && !newContent) return;
    const { type: _type, mode: _mode, ...patch } = newContent ? tabPatchForMode(resolveCloudTabMode(document), document) : {};
    const files = { ...(before.snapshot?.files || {}), ...(document.files || {}) };
    const next = canvasTabsRef.current.map((tab) => (tab.id === tabId ? { ...tab, ...patch, ...(newDrawing ? { snapshot: { ...tab.snapshot, elements, files } } : {}) } : tab));
    canvasTabsRef.current = next;
    setCanvasTabs(next);
    saveCanvasTabs(next).catch(() => {});
    if (activeCanvasIdRef.current !== tabId) return;
    if (newDrawing && apiRef.current?.updateScene) {
      const fingerprint = sceneFingerprint(elements, document.files || {});
      if (cloudSessionRef.current.active) cloudFingerprintsRef.current.set(cloudSessionRef.current.diagramId, { saved: fingerprint, queued: fingerprint });
      apiRef.current.updateScene({ elements: hydrateFilesSync(apiRef.current, elements, document.files || {}).elements, captureUpdate: CaptureUpdateAction.NEVER });
    }
    if (!newContent) return;
    const text = patch.markdownDoc?.text;
    setIncomingContent({ ...patch, tabId, nonce: `cloud-${Date.now()}-${Math.random()}`, apply: (shown) => (typeof text === "string" && shown === before.markdownDoc?.text ? text : null) });
  }, [activeCanvasIdRef, apiRef, canvasTabsRef, sceneOf, setCanvasTabs]);
  /** Says that the open file could not be saved, and tries again by itself when that can help. */
  const showSaveFailure = useCallback((error, fallback) => {
    const retryable = isRetryableSaveError(error);
    const delay = retryable ? nextRetryDelayMs(cloudRetryAttemptRef.current) : 0;
    cloudRetryAttemptRef.current += 1;
    setCloudSaveState({ state: "error", error: error?.message || fallback, retryable, signedOut: error?.status === 401, retryAt: retryable ? Date.now() + delay : 0 });
    if (cloudRetryTimerRef.current) window.clearTimeout(cloudRetryTimerRef.current);
    cloudRetryTimerRef.current = retryable
      ? window.setTimeout(() => { cloudRetryTimerRef.current = null; retryCloudSaveRef.current?.(); }, delay)
      : null;
  }, []);
  const saveTabContentToCloud = useCallback((tabId, content, tabPatch, label) => {
    if (!content || !cloudSessionRef.current.active || cloudDetachedRef.current) return;
    const session = cloudSessionRef.current;
    if (thinkingSaveTimerRef.current) window.clearTimeout(thinkingSaveTimerRef.current);
    setCloudSaveState((current) => (current.state === "pending" && !current.error ? current : { ...current, state: "pending", error: "" }));
    const run = () => {
      thinkingSaveTimerRef.current = null;
      if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
      const api = apiRef.current;
      const tab = canvasTabsRef.current.find((item) => item.id === tabId);
      if (!api || !tab) return;
      let document;
      try {
        document = createCloudDocument({ api, ...sceneOf(tab), appState: api.getAppState?.() || {}, metadata: documentMetadataRef.current, tab: { ...tab, ...tabPatch } });
      } catch (error) {
        setCloudSaveState({ state: "error", error: error.message || `Could not save this ${label}.`, retryable: false, retryAt: 0 });
        return;
      }
      const unsafeEdit = { session, document };
      unsafeCloudEditRef.current = unsafeEdit;
      const markSafe = () => { if (unsafeCloudEditRef.current === unsafeEdit) unsafeCloudEditRef.current = null; };
      const noteLeftTab = (cloudSaveState) => {
        const next = canvasTabsRef.current.map((item) => (item.id === tabId && item.snapshot?.cloudSession?.diagramId === session.diagramId
          ? { ...item, dirty: cloudSaveState.state !== "saved", snapshot: { ...item.snapshot, cloudSession: { ...item.snapshot.cloudSession, revision: session.revision }, cloudSaveState } } : item));
        canvasTabsRef.current = next;
        setCanvasTabs(next);
        saveCanvasTabs(next).catch(() => {});
      };
      setCloudSaveState((current) => (current.state === "saving" && !current.error ? current : { ...current, state: "saving", error: "" }));
      // Sent even when another tab is active by then: this document was made from its own tab, and nothing else saves it.
      const isActive = () => isActiveCloudSession(session, cloudSessionRef.current);
      let pendingEntry = null; // the copy that waits in this browser until the server has confirmed, as for a drawing
      cloudSaveQueueRef.current = cloudSaveQueueRef.current.catch(() => {}).then(async () => {
        const registry = cloudRevisionRegistryRef.current, offlineLayer = getOfflineLayer(), { baseTracker } = offlineLayer;
        let revision = registry.effective(session.diagramId, session.revision), result = null, merged = null;
        pendingEntry = await offlineLayer.recordPendingSave({
          diagramId: session.diagramId, projectId: session.projectId, name: session.name, format: document.format, baseRevision: revision,
          document: { ...document, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) },
        });
        if (pendingEntry) markSafe();
        for (let round = 0; ; round += 1) {
          try {
            result = await workspaceClient.saveDiagram(session.diagramId, revision, { ...document, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) });
            break;
          } catch (error) {
            if (error?.status !== 409 || round === 3) throw error;
            // Saved from another computer meanwhile: put both versions together, as for a drawing.
            const latest = await workspaceTransport.getDiagram(session.diagramId);
            const { diagram: remoteDiagram, document: remoteDocument } = normalizeCloudDiagramResponse(latest, session.diagramId);
            chapterActivityStore.mergeServer(session.diagramId, remoteDiagram);
            if (isActive()) flushOpenEditors();
            const open = canvasTabsRef.current.find((item) => item.id === tabId);
            const scene = open ? sceneOf(open) : document;
            const local = open ? { ...document, elements: scene.elements.filter((element) => element && !element.isDeleted), files: { ...document.files, ...scene.files }, extensions: withTabModeExtension(document.extensions, open) } : document;
            const outcome = mergeScenes({ local, remote: remoteDocument, baseSigs: baseTracker.sigsFor(session.diagramId) });
            if (outcome.losing) getOfflineLayer().queueConflictCopy({ projectId: session.projectId, name: session.name, format: document.format, document: outcome.losing }).catch(() => {});
            document = { ...document, elements: outcome.document.elements, files: outcome.document.files, extensions: outcome.document.extensions };
            unsafeEdit.document = document;
            merged = outcome.stats;
            revision = remoteDiagram.revision ?? latest?.revision ?? latest?.version;
            baseTracker.note(session.diagramId, revision, remoteDocument);
            showTabContent(tabId, document, local);
          }
        }
        const savedRevision = result && result.revision !== undefined && result.revision !== null
          ? result.revision
          : (typeof revision === "number" ? revision + 1 : revision);
        markSafe();
        registry.note(session.diagramId, savedRevision);
        await offlineLayer.acknowledgeSave(pendingEntry, { revision: savedRevision, document }).catch(() => {});
        baseTracker.note(session.diagramId, savedRevision, document);
        const known = cloudFingerprintsRef.current.get(session.diagramId) || {};
        cloudFingerprintsRef.current.set(session.diagramId, { ...known, saved: sceneFingerprint(document.elements, document.files) });
        session.revision = savedRevision;
        if (merged) showToast(describeMerge(merged), "info");
        if (isActive()) setCloudSaveState({ state: "saved", error: "", lastSavedAt: Date.now() });
        else noteLeftTab({ state: "saved", error: "" });
      }).catch(async (error) => {
        await getOfflineLayer().reportSaveFailure(pendingEntry, error);
        const fallback = `Could not save this ${label}.`;
        if (isActive()) showSaveFailure(error, fallback);
        else noteLeftTab({ state: "error", error: error?.message || fallback });
      });
    };
    waitingTabContentSaveRef.current = run;
    thinkingSaveTimerRef.current = window.setTimeout(run, 900);
  }, [apiRef, canvasTabsRef, sceneOf, setCanvasTabs, showSaveFailure, showTabContent, showToast]);
  /** Before another tab takes over: what was typed last is sent now, not after a delay that would find the wrong tab. */
  const flushTabContentSave = useCallback(() => {
    flushOpenEditors();
    if (!thinkingSaveTimerRef.current) return;
    window.clearTimeout(thinkingSaveTimerRef.current);
    waitingTabContentSaveRef.current?.();
  }, []);
  const saveThinkingBoardToCloud = useCallback((tabId, board) => saveTabContentToCloud(tabId, board, { thinkingBoard: board }, "Brainstorming board"), [saveTabContentToCloud]);
  const saveMarkdownDocToCloud = useCallback((tabId, markdownDoc) => saveTabContentToCloud(tabId, markdownDoc, { markdownDoc }, "notebook"), [saveTabContentToCloud]);
  const saveNetworkLabToCloud = useCallback((tabId, networkLab) => saveTabContentToCloud(tabId, networkLab, { networkLab }, "network"), [saveTabContentToCloud]);

  /** Saves a tab that is not (only) a drawing. False when there is nothing of its own to save. */
  const saveOwnContent = useCallback((tab) => {
    if (tab?.markdownDoc && isContentTab(tab)) saveMarkdownDocToCloud(tab.id, tab.markdownDoc);
    else if (tab?.thinkingBoard && isContentTab(tab)) saveThinkingBoardToCloud(tab.id, tab.thinkingBoard);
    else if (tab?.networkLab && isContentTab(tab)) saveNetworkLabToCloud(tab.id, tab.networkLab);
    else return false;
    return true;
  }, [saveMarkdownDocToCloud, saveNetworkLabToCloud, saveThinkingBoardToCloud]);

  const queueSketchSave = useCallback((elements, appState) => {
    if (!cloudSessionRef.current.active || cloudDetachedRef.current) {
      queueLocalSketchSave(elements, appState);
      return;
    }
    // A cloud session must never overwrite the browser-local sketch while its
    // document is loading or after a failed load.
    if (!cloudSceneReadyRef.current || !cloudSessionRef.current.active || !apiRef.current) return;
    // Excalidraw can emit a transient empty scene while restoring/updating a
    // scene. Never let that snapshot replace a non-empty cloud document.
    // Keep any already queued non-empty save intact when an empty callback
    // arrives during restoration.
    if (!hasCloudSceneChange(elements)) return;
    // Scroll, zoom and selection also fire onChange. Only a structural change
    // (elements / files) may start a cloud save; otherwise the save queue churns
    // and risks racing itself into a false revision conflict.
    const guardId = cloudSessionRef.current.diagramId;
    const guardFiles = apiRef.current?.getFiles?.() || {};
    const fingerprint = fingerprintScene(elements, guardFiles);
    const known = cloudFingerprintsRef.current.get(guardId) || {};
    if (!cloudManualSaveRequestedRef.current && (fingerprint === known.queued || fingerprint === known.saved)) return;
    if (!cloudManualSaveRequestedRef.current && known.queued === known.saved && isOnlySettling(known.opened, elements)) {
      cloudFingerprintsRef.current.set(guardId, { ...known, saved: fingerprint, queued: fingerprint });
      return;
    }
    cloudFingerprintsRef.current.set(guardId, { ...known, queued: fingerprint });
    // Excalidraw fires onChange from componentDidUpdate. Returning a new object
    // here on every callback re-renders App, which rebuilds the onChange prop,
    // which makes Excalidraw update and fire onChange again (React #185).
    // Bail out when nothing actually changes.
    setCloudSaveState((current) => (current.state === "pending" && !current.error ? current : { ...current, state: "pending", error: "" }));
    const session = cloudSessionRef.current;
    const api = apiRef.current;
    if (!api || !Array.isArray(elements)) return;
    const savedAppState = appState || api.getAppState?.() || {};
    const savedMetadata = documentMetadataRef.current;
    const savedTab = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current) || null;
    // The drawing of a Markdown page goes with its text, in one save that merges both.
    if (saveOwnContent(savedTab)) { cacheSceneFiles(elements, guardFiles); return; }
    // Building the document serializes the whole scene to measure its size, so it waits until the save is due and a
    // burst of edits pays for it once. Images are cached right away: the page may close before then.
    cacheSceneFiles(elements, guardFiles);
    const buildDocument = () => createCloudDocument({
      api,
      elements,
      appState: savedAppState,
      metadata: savedMetadata,
      // Storyboards tabs record their mode so a reload reopens them as Storyboards.
      tab: savedTab,
      // Deleting every element of an existing cloud diagram is a real edit.
      allowEmpty: allowsEmptyCloudSave(elements),
    });
    if (cloudSaveTimerRef.current) window.clearTimeout(cloudSaveTimerRef.current);
    const run = () => {
      cloudSaveTimerRef.current = null;
      if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
      let document;
      try {
        document = buildDocument();
      } catch (error) {
        // Not queued after all: the next change must be allowed to try again.
        cloudManualSaveRequestedRef.current = false;
        const current = cloudFingerprintsRef.current.get(session.diagramId) || {};
        cloudFingerprintsRef.current.set(session.diagramId, { ...current, queued: current.saved });
        setCloudSaveState({ state: "error", error: error.message || "Could not save this cloud diagram.", retryable: false, retryAt: 0 });
        return;
      }
      setCloudSaveState((current) => (current.state === "saving" && !current.error ? current : { ...current, state: "saving", error: "" }));
      // The queued copy of THIS request: failures are recorded against it, and only a server-confirmed save removes it.
      let pendingEntry = null;
      const unsafeEdit = { session, document };
      unsafeCloudEditRef.current = unsafeEdit;
      const markSafe = () => { if (unsafeCloudEditRef.current === unsafeEdit) unsafeCloudEditRef.current = null; };
      cloudSaveQueueRef.current = cloudSaveQueueRef.current.catch(() => {}).then(async () => {
        // The user may have created a new local drawing while a previous
        // cloud save was waiting in the queue. Never send that stale request.
        if (!isActiveCloudSession(session, cloudSessionRef.current)) markSafe();
        if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
        const registry = cloudRevisionRegistryRef.current;
        const revision = registry.effective(session.diagramId, session.revision);
        // Session history rides beside the scene; the server merges it by session id into its own record.
        // Durable first: the edit is written to the offline outbox before the request leaves, so a dead tab or a
        // lost connection can never lose it. It is removed again once the server acknowledges the save.
        const offlineLayer = getOfflineLayer();
        pendingEntry = await offlineLayer.recordPendingSave({
          diagramId: session.diagramId, projectId: session.projectId, name: session.name, format: document.format, baseRevision: revision,
          document: { ...document, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) },
        });
        if (pendingEntry) markSafe();
        const result = await workspaceClient.saveDiagram(session.diagramId, revision, { ...document, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) });
        markSafe();
        // Record the new revision even if this tab was switched away meanwhile;
        // a stale snapshot copy would otherwise send an old if-match later.
        const savedRevision = result && result.revision !== undefined && result.revision !== null
          ? result.revision
          : (typeof revision === "number" ? revision + 1 : revision);
        registry.note(session.diagramId, savedRevision);
        // The server has confirmed: acknowledge the queued copy FIRST, so nothing after this point (activity merge,
        // UI state) can leave a saved document sitting in the outbox.
        await offlineLayer.acknowledgeSave(pendingEntry, { revision: savedRevision, document }).catch(() => {});
        try { chapterActivityStore.mergeServer(session.diagramId, result); } catch { /* activity history is best-effort */ }
        cloudFingerprintsRef.current.set(session.diagramId, { saved: fingerprint, queued: fingerprint });
        if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
        session.revision = savedRevision;
        setCloudSaveState({ state: "saved", error: "", lastSavedAt: Date.now() });
        if (cloudManualSaveRequestedRef.current) {
          cloudManualSaveRequestedRef.current = false;
          showToast("Saved to Saved Files", "success");
        }
      }).catch(async (error) => {
        // Bookkeeping only, and independent of the UI guard below: even when the tab was switched away, the queued
        // edit must record WHY it is still waiting. Re-throws so the guarded handler decides what the editor shows.
        await getOfflineLayer().reportSaveFailure(pendingEntry, error);
        throw error;
      }).catch((error) => {
        if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
        return reconcileSaveFailure(error);
      });
      const reconcileSaveFailure = async (error) => {
        cloudManualSaveRequestedRef.current = false;
        const known = cloudFingerprintsRef.current.get(session.diagramId) || {};
        cloudFingerprintsRef.current.set(session.diagramId, { ...known, queued: known.saved });
        if (!isRevisionConflict(error)) {
          showSaveFailure(error, "Could not save this cloud diagram.");
          return;
        }
        // A 409 is not necessarily another session: it can be our own duplicate
        // request. Compare against the server copy before alarming the user.
        const showConflict = () => setCloudSaveState({
          state: "conflict",
          error: "This cloud diagram changed in another session. Reload the latest version before continuing; your current edits are still available to download as a backup.",
        });
        try {
          // The raw server copy: the cached/overlaid read would hand back our own queued edit.
          const latest = await workspaceTransport.getDiagram(session.diagramId);
          if (!isActiveCloudSession(session, cloudSessionRef.current)) return;
          const { diagram: remoteDiagram, document: remoteDocument } = normalizeCloudDiagramResponse(latest, session.diagramId);
          chapterActivityStore.mergeServer(session.diagramId, remoteDiagram);
          const remoteRevision = remoteDiagram.revision ?? latest?.revision ?? latest?.version;
          const liveApi = apiRef.current;
          const localFingerprint = sceneFingerprint(
            liveApi?.getSceneElementsIncludingDeleted?.() || [], liveApi?.getFiles?.() || {},
          );
          const verdict = classifyConflict({
            remoteFingerprint: sceneFingerprint(remoteDocument.elements, remoteDocument.files || {}),
            attemptedFingerprint: fingerprint,
            savedFingerprint: known.saved,
            localFingerprint,
          });
          cloudRevisionRegistryRef.current.note(session.diagramId, remoteRevision);
          if (verdict === "self-echo") {
            // The server already holds this exact scene (our earlier request landed): the queued copy is done.
            await getOfflineLayer().acknowledgeSave(pendingEntry, { revision: remoteRevision, document: remoteDocument }).catch(() => {});
            session.revision = remoteRevision ?? session.revision;
            cloudFingerprintsRef.current.set(session.diagramId, { saved: fingerprint, queued: fingerprint });
            setCloudSaveState({ state: "saved", error: "", lastSavedAt: Date.now() });
            return;
          }
          if (verdict === "reload" && liveApi?.updateScene) {
            const restored = restoreElements(remoteDocument.elements, null, { repairBindings: true });
            const hydrated = hydrateFilesSync(liveApi, restored, remoteDocument.files || {});
            liveApi.updateScene({ elements: hydrated.elements, captureUpdate: CaptureUpdateAction.NEVER });
            session.revision = remoteRevision ?? session.revision;
            cloudFingerprintsRef.current.set(session.diagramId, {
              saved: sceneFingerprint(restored, remoteDocument.files || {}),
              queued: sceneFingerprint(restored, remoteDocument.files || {}),
            });
            setCloudSaveState({ state: "saved", error: "", lastSavedAt: Date.now() });
            return;
          }
          if (verdict === "conflict" && liveApi?.updateScene) {
            // Both sides changed. Merge element by element (three-way, against the last state known to be on the
            // server) instead of asking the person to throw one version away.
            const offlineLayer = getOfflineLayer();
            const liveElements = (liveApi.getSceneElementsIncludingDeleted?.() || []).filter((element) => element && !element.isDeleted);
            const result = mergeScenes({
              local: { elements: liveElements, files: liveApi.getFiles?.() || {} },
              remote: remoteDocument,
              baseSigs: offlineLayer.baseTracker.sigsFor(session.diagramId),
            });
            if (result.losing) {
              // The same elements were edited in both places: the version that was not chosen is kept as a separate diagram.
              offlineLayer.queueConflictCopy({ projectId: session.projectId, name: session.name, format: document.format, document: result.losing }).catch(() => {});
            }
            const restored = restoreElements(result.document.elements, null, { repairBindings: true });
            const hydrated = hydrateFilesSync(liveApi, restored, result.document.files || {});
            liveApi.updateScene({ elements: hydrated.elements, captureUpdate: CaptureUpdateAction.NEVER });
            session.revision = remoteRevision ?? session.revision;
            offlineLayer.baseTracker.note(session.diagramId, remoteRevision, remoteDocument);
            const remoteFingerprint = sceneFingerprint(remoteDocument.elements, remoteDocument.files || {});
            // "saved" is what the SERVER holds; the merged scene differs from it, so the follow-up save below sends it.
            cloudFingerprintsRef.current.set(session.diagramId, { saved: remoteFingerprint, queued: remoteFingerprint });
            showToast(describeMerge(result.stats), "info");
            setCloudSaveState({ state: "pending", error: "" });
            window.setTimeout(() => retryCloudSaveRef.current?.(), 0);
            return;
          }
        } catch { /* Could not verify; fall through to the visible conflict. */ }
        setCloudConflictDismissed(false);
        showConflict();
      };
    };
    waitingCloudSaveRef.current = run;
    cloudSaveTimerRef.current = window.setTimeout(run, cloudFlushImmediatelyRef.current ? 0 : 700);
  }, [apiRef, cloudDiagramId, documentMetadataRef, queueLocalSketchSave, saveOwnContent, showSaveFailure, showToast]);

  // The background sync (offline outbox) can finish a save for the open diagram while the editor is idle:
  // adopt the new revision, and the merged scene if the server had moved on.
  useEffect(() => {
    const onOfflineSync = (event) => {
      const detail = event.detail;
      const session = cloudSessionRef.current;
      if (detail?.type !== "synced" || !session.active || detail.diagramId !== session.diagramId) return;
      cloudRevisionRegistryRef.current.note(session.diagramId, detail.revision);
      session.revision = detail.revision;
      const liveApi = apiRef.current;
      const openTab = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current);
      if (detail.merged && detail.document && isContentTab(openTab)) {
        showTabContent(openTab.id, detail.document);
        if (detail.message) showToast(detail.message, "info");
      } else if (detail.merged && detail.document && liveApi?.updateScene) {
        const restored = restoreElements(detail.document.elements, null, { repairBindings: true });
        const hydrated = hydrateFilesSync(liveApi, restored, detail.document.files || {});
        liveApi.updateScene({ elements: hydrated.elements, captureUpdate: CaptureUpdateAction.NEVER });
        const mergedFingerprint = sceneFingerprint(restored, detail.document.files || {});
        cloudFingerprintsRef.current.set(session.diagramId, { saved: mergedFingerprint, queued: mergedFingerprint });
        if (detail.message) showToast(detail.message, "info");
      }
      if (["error", "pending"].includes(cloudSaveStateRef.current.state)) setCloudSaveState({ state: "saved", error: "", lastSavedAt: Date.now() });
    };
    window.addEventListener("sketchizi:offline-sync", onOfflineSync);
    return () => window.removeEventListener("sketchizi:offline-sync", onOfflineSync);
  }, [activeCanvasIdRef, apiRef, canvasTabsRef, showTabContent, showToast]);

  const saveCloudDiagramNow = useCallback(() => {
    const api = apiRef.current;
    if (!cloudSessionRef.current.active || !api) return;
    const activeTabNow = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current);
    if (activeTabNow && (activeTabNow.type === "thinking" || activeTabNow.mode === "thinking")) {
      saveThinkingBoardToCloud(activeTabNow.id, activeTabNow.thinkingBoard);
      return;
    }
    if (activeTabNow && (activeTabNow.type === "markdown" || activeTabNow.mode === "markdown")) {
      saveMarkdownDocToCloud(activeTabNow.id, activeTabNow.markdownDoc);
      return;
    }
    if (activeTabNow && (activeTabNow.type === "network" || activeTabNow.mode === "network")) {
      saveNetworkLabToCloud(activeTabNow.id, activeTabNow.networkLab);
      return;
    }
    cloudManualSaveRequestedRef.current = true;
    cloudFlushImmediatelyRef.current = true;
    queueSketchSave(api.getSceneElements?.() || [], api.getAppState?.() || {});
    cloudFlushImmediatelyRef.current = false;
  }, [apiRef, cloudDiagramId, queueSketchSave, saveThinkingBoardToCloud, saveMarkdownDocToCloud, saveNetworkLabToCloud]);

  retryCloudSaveRef.current = () => {
    const api = apiRef.current;
    if (!api || !cloudSessionRef.current.active || cloudDetachedRef.current) return;
    const retryTab = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current);
    if (retryTab && (retryTab.type === "thinking" || retryTab.mode === "thinking")) {
      saveThinkingBoardToCloud(retryTab.id, retryTab.thinkingBoard);
      return;
    }
    if (retryTab && (retryTab.type === "markdown" || retryTab.mode === "markdown")) {
      saveMarkdownDocToCloud(retryTab.id, retryTab.markdownDoc);
      return;
    }
    if (retryTab && (retryTab.type === "network" || retryTab.mode === "network")) {
      saveNetworkLabToCloud(retryTab.id, retryTab.networkLab);
      return;
    }
    cloudFlushImmediatelyRef.current = true;
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [], api.getAppState?.() || {});
    cloudFlushImmediatelyRef.current = false;
  };

  /** Sends the open page when its last save failed, in an earlier visit or while another tab was open, and nothing else is about to. */
  const resumeContentSave = useCallback(() => {
    const tab = canvasTabsRef.current.find((item) => item.id === activeCanvasIdRef.current);
    const { state } = cloudSaveStateRef.current;
    if (!isContentTab(tab) || !(state === "error" || hasUnsavedCloudState(state))) return;
    if (thinkingSaveTimerRef.current || unsafeCloudEditRef.current || cloudRetryTimerRef.current) return;
    retryCloudSaveRef.current?.();
  }, [activeCanvasIdRef, canvasTabsRef]);

  // A save refused while this canvas's storage was not the active one resumes when that storage becomes active
  // again. Its edits were kept in the canvas meanwhile; nothing was sent to the other target.
  const { epoch: storageEpoch } = useStorageTarget();
  useEffect(() => {
    const session = cloudSessionRef.current;
    if (!session.active || cloudSaveStateRef.current.state !== "error") return;
    const owner = ownerOf("d", session.diagramId);
    if (owner && owner !== resolveRemoteTarget().key) return;
    retryCloudSaveRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageEpoch]);

  useEffect(() => {
    if (cloudSaveState.state !== "saved") return;
    cloudRetryAttemptRef.current = 0;
    if (cloudRetryTimerRef.current) { window.clearTimeout(cloudRetryTimerRef.current); cloudRetryTimerRef.current = null; }
  }, [cloudSaveState.state]);

  // Move to another chapter of the same project. Flushes any pending cloud save first and
  // only records "last opened" - it never changes the chapter's sequence position.
  const navigateToChapter = useCallback(async (target) => {
    if (!target?.id || !cloudSessionRef.current.active) return;
    const projectId = cloudSessionRef.current.projectId || cloudProjectId;
    if (["pending", "saving"].includes(cloudSaveStateRef.current.state)) {
      saveCloudDiagramNow();
      await new Promise((resolve) => setTimeout(resolve, 60));
      await cloudSaveQueueRef.current.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    if (["error", "conflict", "pending", "saving"].includes(cloudSaveStateRef.current.state)
      && !window.confirm("This file has changes that are not saved to Saved Files. Switch files anyway?")) return;
    recordWorkspaceItemOpened(target.id, new Date().toISOString());
    window.location.assign(buildChapterEditorUrl(projectId, target.id));
  }, [cloudProjectId, saveCloudDiagramNow]);

  useEffect(() => {
    if (!cloudDiagramId || !apiReady || !sketchReady || !canvasTabsReady || cloudLoadStartedRef.current || (cloudSessionRef.current.active && !cloudLoadRef.current)) return undefined;
    let cancelled = false;
    let settled = false;
    let applied = false;
    let readyFrame = 0;
    // Bind the load to the tab that started it. The response may arrive after
    // the user has switched to (or opened) another tab.
    const targetTabId = cloudRestoringTabIdRef.current || activeCanvasIdRef.current;
    cloudLoadStartedRef.current = true;
    if (activeCanvasIdRef.current === targetTabId) { // else the open tab has a state of its own
      cloudSceneReadyRef.current = false;
      setCloudSaveState({ state: "loading", error: "" });
    }
    if (cloudLoadRef.current?.tabId !== targetTabId) cloudLoadRef.current = { tabId: targetTabId, answer: workspaceClient.getDiagram(cloudDiagramId) };
    cloudLoadRef.current.answer.catch(() => {}); // said below, by whichever editor is there then
    // An editor that is still starting puts its own first drawing over anything set before.
    const editorStarted = () => new Promise((resolve) => { const api = apiRef.current; if (api?.onEvent) api.onEvent("editor:initialize", resolve); else resolve(); });
    const updateTargetTab = (patch) => {
      const nextTabs = canvasTabsRef.current.map((tab) => (tab.id === targetTabId ? patch(tab) : tab));
      canvasTabsRef.current = nextTabs;
      setCanvasTabs(nextTabs);
      return saveCanvasTabs(nextTabs).catch(() => {});
    };
    cloudLoadRef.current.answer.then(async (result) => {
      await editorStarted();
      if (cancelled || !apiRef.current) return;
      const { diagram, document, session, tab: loadedTab } = readCloudFile(result, { diagramId: cloudDiagramId, projectId: cloudProjectId });
      const { name: loadedCloudName, snapshot: loadedSnapshot } = loadedTab;
      const { elements, format } = loadedSnapshot;
      chapterActivityStore.mergeServer(diagram.id || cloudDiagramId, diagram);
      const disposition = resolveCloudLoadTarget({
        targetTabId,
        activeTabId: activeCanvasIdRef.current,
        tabIds: canvasTabsRef.current.map((tab) => tab.id),
      });
      if (disposition === "drop") {
        settled = true;
        cloudLoadRef.current = null;
        cloudRestoringTabIdRef.current = "";
        forgetCloudLink();
        return;
      }
      if (disposition === "store") {
        // The user is on another tab. Keep the live canvas and cloud flags of
        // that tab untouched; the loaded document is applied from the tab's
        // snapshot the next time the cloud tab is activated.
        updateTargetTab((tab) => ({ ...tab, ...loadedTab })).then(forgetCloudLink);
        settled = true;
        cloudLoadRef.current = null;
        cloudRestoringTabIdRef.current = "";
        return;
      }
      const api = apiRef.current;
      if (!api?.updateScene) throw new Error("The editor is not ready to load this cloud diagram.");
      documentMetadataRef.current = {
        metadata: document.metadata || {},
        extensions: document.extensions || {},
        format,
      };
      cloudDetachedRef.current = false;
      setCloudDetached(false);
      cloudSceneReadyRef.current = false;
      cloudSessionRef.current = session;
      setCloudDocumentName(loadedCloudName);
      // Register binary files BEFORE the scene so the first paint already has
      // every icon (no gray placeholder boxes).
      const hydrated = hydrateFilesSync(api, elements, document.files || {});
      api.updateScene({
        elements: hydrated.elements,
        appState: { ...api.getAppState(), ...sanitizeCloudAppState(document.appState || {}), selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null },
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      api.history?.clear?.();
      if (hydrated.missing.length) hydrateMissingFromCache(api, hydrated.missing).catch(() => {});
      cloudRevisionRegistryRef.current.note(session.diagramId, session.revision);
      {
        const loadedFp = sceneFingerprint(elements, document.files || {});
        cloudFingerprintsRef.current.set(session.diagramId, { saved: loadedFp, queued: loadedFp, opened: openedScene(elements) });
      }
      if (loadedSnapshot.systemDesign) api.systemDesignWorkspace?.restoreTabState?.(targetTabId, loadedSnapshot.systemDesign);
      setCloudConflictDismissed(false);
      setCurrentFileRef.current?.(null);
      setSavedSketch({ elements, appState: document.appState || {}, files: document.files || {}, metadata: document.metadata || {}, extensions: document.extensions || {}, format });
      applied = true;
      cloudLoadRef.current = null;
      updateTargetTab((tab) => ({ ...tab, ...loadedTab, snapshot: { ...loadedSnapshot, cloudSession: { ...cloudSessionRef.current } } })).then(forgetCloudLink);
      // Same as for a tab: a saved view is kept.
      if (!hasSavedView(sanitizeCloudAppState(document.appState || {}))) showOpenedDrawing(api, elements);

      // Excalidraw can emit onChange callbacks after updateScene returns.
      // Keep the restoration guard active through the next paint so those
      // callbacks cannot start the normal React/persistence pipeline midway
      // through cloud hydration.
      readyFrame = window.requestAnimationFrame(() => {
        readyFrame = 0;
        settled = true;
        if (cancelled) return;
        cloudSceneReadyRef.current = true;
        cloudRestoringTabIdRef.current = "";
        setCloudSaveState({ state: "saved", error: "" });
      });
    }).catch((error) => {
      if (cancelled) return;
      settled = true;
      cloudLoadRef.current = null;
      const message = error.message || "Could not load this cloud diagram.";
      // The link stays for another try after a reload, until the person moves on to another tab.
      if (isDeadCloudLink(error)) forgetCloudLink();
      else failedLinkTabIdRef.current = targetTabId;
      cloudRestoringTabIdRef.current = "";
      if (activeCanvasIdRef.current === targetTabId) {
        cloudSessionRef.current.active = false;
        cloudSceneReadyRef.current = true;
        setCloudSaveState({ state: "error", error: message });
      } else {
        // Do not touch the live state of whichever tab is active now.
        updateTargetTab((tab) => ({ ...tab, snapshot: { ...tab.snapshot, cloudSaveState: { state: "error", error: message } } }));
      }
    });
    return () => {
      cancelled = true;
      if (readyFrame) {
        // The scene was already restored; finish the ready transition now so
        // the tab is not left ignoring every onChange event.
        window.cancelAnimationFrame(readyFrame);
        readyFrame = 0;
        cloudSceneReadyRef.current = true;
        cloudRestoringTabIdRef.current = "";
      } else if (!settled && !applied) {
        // The request was abandoned before it produced anything (dependency
        // change). Allow the effect to start it again instead of leaving the
        // tab on its empty placeholder forever.
        cloudLoadStartedRef.current = false;
      }
    };
  }, [apiReady, canvasTabsReady, cloudDiagramId, cloudProjectId, documentMetadataRef, setSavedSketch, sketchReady]);

  useEffect(() => {
    if (!failedLinkTabIdRef.current || failedLinkTabIdRef.current === activeCanvasIdRef.current) return;
    failedLinkTabIdRef.current = "";
    forgetCloudLink();
  });

  const flushPendingCloudSave = useCallback(() => {
    flushOpenEditors();
    if (!cloudSessionRef.current.active || cloudDetachedRef.current || !apiRef.current) return;
    const api = apiRef.current;
    cloudFlushImmediatelyRef.current = true;
    queueSketchSave(api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [], api.getAppState?.() || {});
    cloudFlushImmediatelyRef.current = false;
    // The call above skips a scene that is already waiting for its timer, and timers do not run once the page closes.
    if (cloudSaveTimerRef.current) { window.clearTimeout(cloudSaveTimerRef.current); waitingCloudSaveRef.current?.(); }
    if (thinkingSaveTimerRef.current) { window.clearTimeout(thinkingSaveTimerRef.current); waitingTabContentSaveRef.current?.(); }
  }, [apiRef, queueSketchSave]);

  /** Sends what the open cloud file still has to send. True once the server has all of it, false when that did not work in time. */
  const settleCloudSave = useCallback(async () => {
    const session = cloudSessionRef.current;
    const state = () => cloudSaveStateRef.current.state;
    const waiting = () => Boolean(cloudSaveTimerRef.current || thinkingSaveTimerRef.current);
    const unsent = () => waiting() || Boolean(unsafeCloudEditRef.current) || isCloudBehind(state());
    if (state() === "conflict") return false; // the person decides
    // A change of this very moment is not on its way yet: the drawing is compared with the one that was saved.
    if (unsent() || cloudFingerprintsRef.current.has(session.diagramId)) flushPendingCloudSave();
    const until = Date.now() + SETTLE_MS;
    const pause = (ms) => new Promise((resolve) => { window.setTimeout(resolve, ms); });
    while (unsent()) {
      if (Date.now() >= until) return false;
      await pause(50); // the state on screen follows a moment later
      await Promise.race([cloudSaveQueueRef.current.catch(() => {}), pause(Math.max(0, until - Date.now()))]);
      await pause(50);
      if (!isActiveCloudSession(session, cloudSessionRef.current)) return false;
      if (!waiting() && ["error", "conflict"].includes(state())) return false;
    }
    return true;
  }, [flushPendingCloudSave]);

  useEffect(() => {
    const onPageHide = () => {
      flushPendingCloudSave();
      const unsafe = unsafeCloudEditRef.current;
      if (!unsafe) return;
      const { session, document } = unsafe;
      getOfflineLayer().keepForNextPage({
        diagramId: session.diagramId, projectId: session.projectId, name: session.name, format: document.format,
        baseRevision: cloudRevisionRegistryRef.current.effective(session.diagramId, session.revision),
        document: { ...document, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) },
      });
    };
    const onPageShow = (event) => {
      if (event.persisted && cloudSessionRef.current.active) getOfflineLayer().forgetKept(cloudSessionRef.current.diagramId);
    };
    const retryIfWaiting = () => {
      const current = cloudSaveStateRef.current;
      if (current.state === "error" && (current.retryable || current.signedOut)) retryCloudSaveRef.current?.();
    };
    // Signed in again, here or in another window: what could not be sent goes now.
    const retryIfSignedInAgain = (event) => {
      const current = cloudSaveStateRef.current;
      if (current.state === "error" && current.signedOut && !event.detail?.signedOut) retryCloudSaveRef.current?.();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushPendingCloudSave();
      else retryIfWaiting();
    };
    // Warn before closing the tab while edits have not reached the database (a pagehide fetch is not reliable).
    const onBeforeUnload = (event) => {
      if (!cloudSessionRef.current.active || cloudDetachedRef.current) return;
      if (!["pending", "saving", "error", "conflict"].includes(cloudSaveStateRef.current.state)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    const onShowConflict = () => setCloudConflictDismissed(false);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", retryIfWaiting);
    window.addEventListener("focus", retryIfSignedInAgain);
    window.addEventListener("sketchizi:auth-changed", retryIfSignedInAgain);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("sketchizi:show-cloud-conflict", onShowConflict);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", retryIfWaiting);
      window.removeEventListener("focus", retryIfSignedInAgain);
      window.removeEventListener("sketchizi:auth-changed", retryIfSignedInAgain);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("sketchizi:show-cloud-conflict", onShowConflict);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (cloudSaveTimerRef.current) window.clearTimeout(cloudSaveTimerRef.current);
      if (cloudRetryTimerRef.current) window.clearTimeout(cloudRetryTimerRef.current);
    };
  }, [apiRef, cloudDiagramId, flushPendingCloudSave]);

  return {
    documentMetadataRef,
    savedSketch,
    setSavedSketch,
    sketchReady,
    storageError,
    setStorageError,
    saveStatus,
    saveTimerRef,
    persistSketchNow,
    retryLocalSave,
    resetLocalSketch,
    downloadRecoveryBackup,
    downloadCanvasFile,
    cloudDiagramId,
    cloudProjectId,
    cloudSessionRef,
    cloudSaveTimerRef,
    cloudSaveQueueRef,
    cloudLoadStartedRef,
    cloudHydrationPendingTabIdRef,
    resumeContentSave,
    cloudRestoringTabIdRef,
    cloudDetachedRef,
    cloudDetached,
    setCloudDetached,
    cloudSceneReadyRef,
    cloudSaveState,
    setCloudSaveState,
    cloudDocumentName,
    setCloudDocumentName,
    cloudRevisionRegistryRef,
    cloudFingerprintsRef,
    cloudConflictDismissed,
    setCloudConflictDismissed,
    cloudSaveStateRef,
    chapterNav,
    cloudSaveDialogOpen,
    setCloudSaveDialogOpen,
    cloudOptimizePrompt,
    confirmCloudOptimize,
    keepCloudLocalOnly,
    saveDrawingToCloud,
    queueSketchSave,
    saveThinkingBoardToCloud,
    saveMarkdownDocToCloud,
    saveNetworkLabToCloud,
    flushTabContentSave,
    showTabContent,
    incomingContent,
    saveCloudDiagramNow,
    settleCloudSave,
    navigateToChapter,
    fileManagerBridgeRef,
  };
}

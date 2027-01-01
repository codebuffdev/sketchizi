import { hasSavedView, showOpenedDrawing } from "../features/canvas/showElements.js";
import { useCallback, useEffect, useRef } from "react";
import { closeOnEscape } from "../features/hud/popoverEscape.js";
import { sanitizeTabAppState, createCanvasTabId } from "../features/workspace/tabSnapshot.js";
import { saveCanvasTabs, saveClosedTabs, loadClosedTabs, saveCanvasTabsPagehideBackup, clearSketch } from "../persistence.js";
import { newCanvasBackground } from "../features/navigation/canvasTheme.js";
import { tabWithoutPages } from "../features/workspace/pagesToFrames.js";
import { logger } from "../logging/logger";
import { isValidCanvasStartDate, createTabDates } from "../features/canvas/canvasStartDate.js";
import { restoreElements, CaptureUpdateAction } from "@excalidraw/excalidraw";
import { hydrateFilesSync, hydrateMissingFromCache } from "../features/workspace/binaryFileCache.js";
import { isShapeCreationActive, isTransformGestureActive } from "../features/canvas/transformGesture.js";
import { EDIT_SAVE_DELAY_MS, VIEW_SAVE_DELAY_MS, isViewOnlyChange, planTabSave, shouldWaitForGesture, snapshotContent } from "../features/workspace/tabSavePolicy.js";
import { flushOpenEditors } from "./useFlushOnLeave.js";
import { useBrowserFiles } from "./useBrowserFiles.js";
import { useSharedTabs } from "./useSharedTabs.js";
import { sceneFingerprint } from "../features/workspace/cloudSaveGuard.js";
import { hasCloudSceneChange, allowsEmptyCloudSave } from "../features/workspace/cloudSavePolicy.js";
import { isPristineCanvas } from "../features/workspace/tabClose.js";
import { createCloudDocument } from "../features/workspace/cloudDocument.js";
import { clearWorkspaceCache, workspaceClient } from "../features/workspace/workspaceClient.js";
import { registerTabOwners, tabBelongsToProvider } from "../features/workspace/diagramOwnership.js";
import { CLOUD_PROVIDER_KEY, resolveRemoteTarget } from "../services/storage/storageTargets.js";
import { referencedTabIds, backlinksFor, buildLinkIndex } from "../features/links/linkIndex.js";
import { MAX_PROTECTED_CLOSED_TABS, normalizeClosedTabs, buildClosedTabRecord, pushClosedTab, restoreClosedTab, removeClosedTab, isTabBackedByFileOrCloud } from "../features/workspace/closedTabs.js";
import { chapterActivityStore } from "../features/canvas/chapterActivity.js";
import { withCurrentName } from "../features/workspace/tabLabel.js";
import { readCloudFile } from "../features/workspace/cloudFileTab.js";
import { cleanMarkdown, markdownTabName } from "../features/files/markdownFile.js";
import { createOnce, mayBeMade } from "../features/workspace/createKey.js";
import { openedScene } from "../features/workspace/openedScene.js";
import { askToKeepStorage } from "../services/storage/keepStorage.js";
import { versionTab } from "../features/workspace/cloudVersions.js";
import { normalizeCloudDiagramResponse } from "../features/workspace/cloudDiagramPayload.js";
import { recordWorkspaceItemOpened } from "../features/workspace/workspacePresentation.js";
import { buildChapterEditorUrl } from "../features/workspace/useChapterNavigation.js";
import { requestOpenDashboard } from "../features/workspace/dashboardOpenState.js";
import { readDiagramRows, findDuplicateDiagramName } from "../features/workspace/diagramNames.js";
import { isAtDiagramLimit } from "../features/workspace/diagramLimit.js";
import { resolveChapterSequence, readChapterLayout, appendChapter, writeChapterLayout, buildChapterLayout } from "../features/workspace/chapterSequence.js";
import { DEFAULT_SYSTEM_DESIGN_TAB_STATE, persistSystemDesignTabState } from "../features/system-design/systemDesignTabState.js";
import { createFramesScaffold } from "../features/frames/frameElements.js";
import { createBoard as createThinkingBoard } from "../features/thinking/thinkingModel.js";
import { createLab } from "../features/network-lab/newLab.js";
import { createMarkdownDoc } from "../features/markdown/markdownDocModel.js";
import { orderTabsByPin, togglePinTab, PIN_LIMIT_MESSAGE } from "../features/workspace/tabPinning.js";
import { archiveDeletedDocument } from "../features/notion/notionClient.js";
import { getOfflineLayer } from "../features/offline/runtime.js";
import { documentSignatures, mergeElements, mergeScenes } from "../features/offline/sceneMerge.js";
import { withTabModeExtension } from "../features/workspace/cloudTabMode.js";
import { contentOf, isContentTab } from "../features/workspace/tabContent.js";
import { sceneOfTab } from "../features/workspace/tabScene.js";
import { hasUnsavedCloudState, isCloudBehind, isSameContent, planCloudRefresh } from "../features/workspace/startupTabs.js";

/** The drawing of a tab as the editor starts with it, or null when the tab has none yet. */
const sketchOf = (snapshot, elements = snapshot?.elements) => (snapshot?.elements
  ? { elements, appState: snapshot.appState || {}, files: snapshot.files || {}, metadata: snapshot.metadata || {}, extensions: snapshot.extensions || {}, format: snapshot.format || "excalidraw" } : null);

/**
 * Tab & workspace lifecycle, phase 2: everything that acts on the open canvas tabs.
 *
 *  - snapshot capture/apply and persistence of the tab list
 *  - switching, creating, reordering and closing tabs (including the close-tab prompt)
 *  - recently-closed tab archive / reopen
 *  - first-load restore of stored tabs (and rehydrating cloud tabs)
 *  - pagehide flush, dirty-state sync and cloud workspace navigation helpers
 *
 * Phase 1 (state and refs) lives in useWorkspaceTabState. This hook is called after
 * useDocumentPersistence and useFileManager because it consumes their results.
 *
 * Moved verbatim out of App.jsx; declaration order (and therefore effect order) is unchanged.
 */
export function useWorkspaceTabs({
  activeCanvasId,
  activeCanvasIdRef,
  apiReady,
  apiRef,
  canvasTabsRef,
  canvasTabsReady,
  canvasTabsRestoredRef,
  canvasTabsSaveTimerRef,
  closeTabPrompt,
  closedTabToastTimerRef,
  closedTabsRef,
  cloudDetachedRef,
  cloudDiagramId,
  cloudDocumentName,
  cloudFingerprintsRef,
  cloudHydrationPendingTabIdRef,
  cloudLoadStartedRef,
  cloudRestoringTabIdRef,
  cloudRevisionRegistryRef,
  cloudSaveQueueRef,
  cloudSaveState,
  cloudSaveStateRef,
  cloudSaveTimerRef,
  cloudSceneReadyRef,
  cloudSessionRef,
  currentFile,
  currentFileRef,
  documentDirty,
  documentMetadataRef,
  fileActionsRef,
  flushTabContentSave,
  showTabContent,
  getCurrentFileSceneSignature,
  globalThemeRef,
  handleExcalidrawAPI,
  markCurrentDocumentChanged,
  retryLocalSave,
  saveStatus,
  setActiveCanvasId,
  setActiveWorkspaceTabId,
  setCanvasTabs,
  setCanvasTabsReady,
  setCloseTabPrompt,
  setClosedTabToast,
  setClosedTabs,
  setCloudDetached,
  setCloudDocumentName,
  setCloudSaveState,
  settleCloudSave,
  setCurrentFile,
  setCurrentFileRef,
  setDontAskDraftChecked,
  setSavedSketch,
  setStartupChooserOpen,
  setStorageError,
  showToast,
  sketchReady,
  skipDraftPromptRef,
  startupChoiceMadeRef,
  startupTabs,
  toolStyles,
  systemDesignRef,
  recentFileTabsRef,
  roomTabIdRef,
} = {}) {
  // Read volatile UI state through a ref so captureCanvasTabSnapshot (and every
  // callback built on it, including Excalidraw's onChange) keeps a stable
  // identity. A changing onChange prop makes Excalidraw re-run componentDidUpdate
  // and call onChange again, which is what turned a status update into a loop.
  const canvasSnapshotStateRef = useRef(null);
  canvasSnapshotStateRef.current = { documentDirty, cloudSaveState, cloudDocumentName };
  const captureCanvasTabSnapshot = useCallback((elements, appState) => {
    const api = apiRef.current;
    const live = canvasSnapshotStateRef.current;
    const sceneElements = Array.isArray(elements) ? elements : (api?.getSceneElementsIncludingDeleted?.() || api?.getSceneElements?.() || []);
    const sceneAppState = appState || api?.getAppState?.() || {};
    return {
      elements: sceneElements,
      appState: sanitizeTabAppState(sceneAppState),
      files: api?.getFiles?.() || {},
      metadata: documentMetadataRef.current?.metadata || {},
      extensions: documentMetadataRef.current?.extensions || {},
      format: documentMetadataRef.current?.format || "excalidraw",
      file: currentFileRef.current || null,
      cloudSession: { ...cloudSessionRef.current },
      fileSceneSignature: getCurrentFileSceneSignature?.() || null,
      fileDirty: live.documentDirty,
      cloudDetached: cloudDetachedRef.current,
      cloudSaveState: { ...live.cloudSaveState },
      cloudDocumentName: live.cloudDocumentName,
      // Per-tool style memory travels with the tab so it survives tab switches and reloads.
      toolStylePresets: toolStyles.exportCanvas(activeCanvasIdRef.current) || undefined,
      systemDesign: systemDesignRef?.current?.getTabState?.(activeCanvasIdRef.current),
    };
  }, [apiRef, currentFileRef, getCurrentFileSceneSignature, toolStyles, systemDesignRef]);

  // The write that canvasTabsSaveTimerRef / canvasTabsIdleSaveRef has pending: "edit", or "view" (camera only).
  const pendingTabSaveKindRef = useRef("edit");
  const unsavedTabsSinceRef = useRef(0);
  const savedContentRef = useRef(null);
  const persistCanvasTabs = useCallback((nextTabs) => {
    // Pinned tabs always sit at the far left and never exceed the pin cap.
    const normalizedTabs = orderTabsByPin(nextTabs).map((tab) => ({ ...tab, active: tab.id === activeCanvasIdRef.current }));
    canvasTabsRef.current = normalizedTabs;
    setCanvasTabs(normalizedTabs);
    if (canvasTabsSaveTimerRef.current) window.clearTimeout(canvasTabsSaveTimerRef.current);
    pendingTabSaveKindRef.current = "edit";
    canvasTabsSaveTimerRef.current = window.setTimeout(() => {
      canvasTabsSaveTimerRef.current = null;
      unsavedTabsSinceRef.current = 0;
      saveCanvasTabs(canvasTabsRef.current).catch((error) => {
        logger.warn("Canvas tabs could not be saved", { category: "persistence", error });
      });
    }, 450);
  }, []);

  const persistSystemDesignState = useCallback((tabId, systemDesign) => {
    if (!tabId || !canvasTabsRestoredRef.current) return;
    const nextTabs = persistSystemDesignTabState(canvasTabsRef.current, tabId, systemDesign);
    persistCanvasTabs(nextTabs);
  }, [persistCanvasTabs]);

  const updateActiveCanvasStartDate = useCallback((startDate) => {
    if (!isValidCanvasStartDate(startDate)) return;
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current
      ? { ...tab, startDate }
      : tab));
  }, [persistCanvasTabs]);

  const updateCanvasActivity = useCallback((tabId, activity) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId
      ? { ...tab, activity }
      : tab));
  }, [persistCanvasTabs]);

  const openTodoTab = useCallback(() => {
    const tabId = activeCanvasIdRef.current;
    const nextTabs = canvasTabsRef.current.map((tab) => tab.id === tabId ? { ...tab, todoTabOpen: true, todoTabActive: true } : { ...tab, todoTabActive: false });
    persistCanvasTabs(nextTabs);
    setActiveWorkspaceTabId(`todo:${tabId}`);
  }, [persistCanvasTabs]);

  const closeTodoTab = useCallback((canvasId) => {
    const nextTabs = canvasTabsRef.current.map((tab) => tab.id === canvasId ? { ...tab, todoTabOpen: false, todoTabActive: false } : tab);
    persistCanvasTabs(nextTabs);
    setActiveWorkspaceTabId((current) => current === `todo:${canvasId}` ? canvasId : current);
  }, [persistCanvasTabs]);

  const updateCanvasTodoItems = useCallback((tabId, todoItems) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId
      ? { ...tab, todoItems }
      : tab));
  }, [persistCanvasTabs]);

  // The content of such a tab changed: a file it was saved to is behind now.
  const noteContentChange = useCallback((tabId) => {
    if (tabId === activeCanvasIdRef.current && currentFileRef.current) markCurrentDocumentChanged(apiRef.current?.getSceneElementsIncludingDeleted?.() || []);
  }, [activeCanvasIdRef, apiRef, currentFileRef, markCurrentDocumentChanged]);

  // Thinking Board content rides on its tab (like Todo items). The board component owns the live copy and
  // hands a debounced snapshot back here; the tab-bar rename keeps the board title in step.
  const updateThinkingBoard = useCallback((tabId, thinkingBoard) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId
      ? {
        ...tab,
        thinkingBoard,
        // Follow the board title only when it was edited in the board; a tab-bar rename is never reverted.
        ...(thinkingBoard?.title?.trim() && tab.thinkingBoard?.title !== thinkingBoard.title ? { name: thinkingBoard.title.trim() } : {}),
      }
      : tab));
    noteContentChange(tabId);
  }, [noteContentChange, persistCanvasTabs]);

  // The machines and cables of a Network tab ride on it in the same way.
  const updateNetworkLab = useCallback((tabId, networkLab) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId ? { ...tab, networkLab } : tab));
    noteContentChange(tabId);
  }, [noteContentChange, persistCanvasTabs]);

  // A Markdown tab keeps its text on the tab (like Thinking Boards). A rename in the tab bar is kept: the
  // document title only drives the tab name when the title itself was edited.
  const updateMarkdownDoc = useCallback((tabId, markdownDoc) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId ? { ...tab, markdownDoc } : tab));
    noteContentChange(tabId);
  }, [noteContentChange, persistCanvasTabs]);

  // Live Notion documents keep their sync state on the tab (`tab.notionLive`), next to the Markdown text.
  // `name` follows a rename made in Notion (the page title is the tab name).
  const updateNotionLive = useCallback((tabId, update, { name } = {}) => {
    persistCanvasTabs(canvasTabsRef.current.map((tab) => {
      if (tab.id !== tabId) return tab;
      const next = typeof update === "function" ? update(tab.notionLive || null) : update;
      const renamed = typeof name === "string" && name.trim() ? { name: name.trim().slice(0, 120) } : {};
      if (next === null) { const { notionLive: _removed, ...rest } = tab; return { ...rest, ...renamed }; }
      return { ...tab, ...renamed, notionLive: next };
    }));
  }, [persistCanvasTabs]);

  // Pending idle-time save of the tabs manifest (see persistActiveCanvasSnapshot); pagehide treats it as unsaved.
  const canvasTabsIdleSaveRef = useRef(null);
  const persistActiveCanvasSnapshot = useCallback((elements, appState) => {
    if (!canvasTabsRestoredRef.current) return;
    const snapshot = captureCanvasTabSnapshot(elements, appState);
    const activeTab = canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current);
    const hasPersistenceChanges = Boolean(snapshot.fileDirty || snapshot.documentDirty
      || ["pending", "saving", "error", "conflict"].includes(snapshot.cloudSaveState?.state));
    // Excalidraw also emits onChange while a tab is restored: that alone is not an authored draft.
    const pristine = isPristineCanvas({
      tab: activeTab ? { ...activeTab, dirty: false } : null,
      snapshot,
      elements: snapshot.elements,
      dirty: hasPersistenceChanges,
    });
    const next = canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current
      // A cloud file is saved or not, which its save state says; panning or selecting is no change.
      ? { ...tab, snapshot, dirty: snapshot.cloudSession.active && !snapshot.cloudDetached ? isCloudBehind(snapshot.cloudSaveState?.state) : !pristine }
      : tab);

    // Scene changes arrive from Excalidraw's onChange callback. Persist the
    // snapshot without setting React state here: updating the tab manifest UI
    // on every scene event can feed a render loop back into the editor while
    // a cloud document is being restored.
    canvasTabsRef.current = next;
    const content = snapshotContent(activeCanvasIdRef.current, snapshot, !pristine);
    const plan = planTabSave({
      viewOnly: isViewOnlyChange(savedContentRef.current, content),
      savePending: canvasTabsSaveTimerRef.current !== null || canvasTabsIdleSaveRef.current !== null,
      pendingKind: pendingTabSaveKindRef.current,
    });
    savedContentRef.current = content;
    if (plan === "keep") return;
    pendingTabSaveKindRef.current = plan === "later" ? "view" : "edit";
    if (!unsavedTabsSinceRef.current) unsavedTabsSinceRef.current = Date.now();
    if (canvasTabsSaveTimerRef.current) window.clearTimeout(canvasTabsSaveTimerRef.current);
    const saveWhenDue = () => {
      canvasTabsSaveTimerRef.current = null;
      const live = apiRef.current?.getAppState?.();
      const gestureActive = isTransformGestureActive(live) || isShapeCreationActive(live);
      if (shouldWaitForGesture({ gestureActive, unsavedSince: unsavedTabsSinceRef.current, now: Date.now() })) {
        canvasTabsSaveTimerRef.current = window.setTimeout(saveWhenDue, EDIT_SAVE_DELAY_MS);
        return;
      }
      // IndexedDB copies every tab's scene on the main thread: wait for an idle moment (at most 1.5 s) so a short
      // pause in a pan or drag never turns into a hitch.
      const save = () => {
        canvasTabsIdleSaveRef.current = null;
        unsavedTabsSinceRef.current = 0;
        saveCanvasTabs(canvasTabsRef.current).then(() => { if (!pristine) askToKeepStorage(); }, (error) => {
          savedContentRef.current = null; // the next change of any kind retries promptly
          logger.warn("Canvas tabs could not be saved", { category: "persistence", error });
        });
      };
      if (canvasTabsIdleSaveRef.current !== null) window.cancelIdleCallback?.(canvasTabsIdleSaveRef.current);
      if (typeof window.requestIdleCallback === "function") canvasTabsIdleSaveRef.current = window.requestIdleCallback(save, { timeout: 1500 });
      else save();
    };
    canvasTabsSaveTimerRef.current = window.setTimeout(saveWhenDue, plan === "later" ? VIEW_SAVE_DELAY_MS : EDIT_SAVE_DELAY_MS);
  }, [apiRef, captureCanvasTabSnapshot]);

  const applyCanvasTabSnapshot = useCallback((tab) => {
    const api = apiRef.current;
    if (!api?.updateScene) return;
    const snapshot = tab?.snapshot || {};
    if (tab?.id) toolStyles.hydrateCanvas(tab.id, snapshot.toolStylePresets);
    if (tab?.id) systemDesignRef?.current?.restoreTabState?.(tab.id, snapshot.systemDesign);
    const elements = restoreElements(Array.isArray(snapshot.elements) ? snapshot.elements : [], null, { repairBindings: true });
    documentMetadataRef.current = {
      metadata: snapshot.metadata || {},
      extensions: snapshot.extensions || {},
      format: snapshot.format || "excalidraw",
    };
    cloudDetachedRef.current = snapshot.cloudDetached !== false;
    setCloudDetached(cloudDetachedRef.current);
    cloudSceneReadyRef.current = Boolean(snapshot.cloudSession?.active);
    cloudSessionRef.current = snapshot.cloudSession || { active: false, diagramId: "", projectId: "", revision: null, name: "" };
    // A tab whose file is still on its way says so, whatever it was kept with; one whose load has ended does not.
    const loading = Boolean(cloudRestoringTabIdRef.current) && cloudRestoringTabIdRef.current === tab.id;
    setCloudSaveState(loading ? { state: "loading", error: "" }
      : snapshot.cloudSaveState && snapshot.cloudSaveState.state !== "loading" ? snapshot.cloudSaveState : { state: "inactive", error: "" });
    setCloudDocumentName(snapshot.cloudDocumentName || snapshot.cloudSession?.name || "Cloud diagram");
    const hydrated = hydrateFilesSync(api, elements, snapshot.files || {});
    api.updateScene({
      elements: hydrated.elements,
      appState: { ...api.getAppState(), ...sanitizeTabAppState(snapshot.appState), theme: globalThemeRef.current, selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    api.history?.clear?.();
    if (hydrated.missing.length) hydrateMissingFromCache(api, hydrated.missing).catch(() => {});
    if (snapshot.cloudSession?.active && snapshot.cloudSession.diagramId) {
      // The snapshot's session copy can be older than a save that finished
      // after it was captured; the registry keeps the newest revision.
      cloudRevisionRegistryRef.current.note(snapshot.cloudSession.diagramId, snapshot.cloudSession.revision);
      const known = cloudFingerprintsRef.current.get(snapshot.cloudSession.diagramId);
      if (!known) {
        const fp = sceneFingerprint(elements, snapshot.files || {});
        cloudFingerprintsRef.current.set(snapshot.cloudSession.diagramId, { saved: fp, queued: fp, opened: openedScene(elements) });
      } else if (known.queued === known.saved) {
        // The editor starts anew with every tab, and recalculates the arrows again.
        cloudFingerprintsRef.current.set(snapshot.cloudSession.diagramId, { ...known, opened: openedScene(elements) });
      }
    }
    setSavedSketch(sketchOf(snapshot, elements));
    setCurrentFile(snapshot.file || null, snapshot.fileSceneSignature || undefined);
    // A tab that already has a saved view keeps its own pan and zoom; only one that has never been viewed is fitted
    // to its content.
    if (!hasSavedView(sanitizeTabAppState(snapshot.appState))) showOpenedDrawing(api, elements);
  }, [apiRef, setCurrentFile, setSavedSketch, toolStyles, systemDesignRef, persistCanvasTabs]);

  const tabShownRef = useRef(null); // called once a new tab's own editor has started, with the tab's content in it
  useEffect(() => {
    if (!apiReady || !apiRef.current) return;
    // A cloud deep-link is already restoring this tab from the server. Do not
    // let the generic tab effect reapply its cached snapshot over that load.
    if (cloudHydrationPendingTabIdRef.current === activeCanvasId) {
      cloudHydrationPendingTabIdRef.current = "";
      return;
    }
    const activeTab = canvasTabsRef.current.find((tab) => tab.id === activeCanvasId);
    if (activeTab?.snapshot) applyCanvasTabSnapshot(activeTab);
    const shown = tabShownRef.current;
    tabShownRef.current = null;
    // An editor that is still starting would lose the view of what is loaded into it (see showOpenedDrawing).
    if (shown) { if (apiRef.current.onEvent) apiRef.current.onEvent("editor:initialize", shown); else shown(); }
  }, [apiReady, activeCanvasId, applyCanvasTabSnapshot]);

  /** The open tab becomes a normal canvas, whatever it was, with what is drawn on it. */
  const makeActiveTabCanvas = useCallback(() => {
    const tabId = activeCanvasIdRef.current;
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId
      ? { ...tab, type: "canvas", mode: "infinity", snapshot: apiRef.current ? captureCanvasTabSnapshot() : (tab.snapshot || {}) }
      : tab));
  }, [apiRef, captureCanvasTabSnapshot, persistCanvasTabs]);

  // Cloud tabs shown from this device's copy whose server copy is not known yet: diagramId ->
  // { revision, shown, sigs }.
  const unconfirmedCloudRef = useRef(new Map());
  /** `save: false` leaves the tab without sending it anywhere: it is saved already, and nobody is signed in any more. */
  const switchCanvasTab = useCallback((nextId, { save = true } = {}) => {
    if (!nextId || nextId === activeCanvasIdRef.current) return;
    flushTabContentSave?.();
    const previousId = activeCanvasIdRef.current;
    const currentSnapshot = apiRef.current
      ? captureCanvasTabSnapshot()
      : (canvasTabsRef.current.find((tab) => tab.id === previousId)?.snapshot || null);
    const currentTabs = canvasTabsRef.current.map((tab) => tab.id === previousId
      ? { ...tab, ...(currentSnapshot ? { snapshot: currentSnapshot } : {}) }
      : tab.id === nextId ? { ...tab, todoTabActive: false } : tab);
    const target = currentTabs.find((tab) => tab.id === nextId);
    if (!target) return;
    // The server's copy of a cloud tab may still be on its way after a reload (see refreshCloudTabs). An untouched
    // tab then has nothing to save, and an edited one is merged with the server's copy instead of replacing it.
    const unconfirmedFor = (diagramId) => {
      const entry = unconfirmedCloudRef.current.get(diagramId);
      if (entry && !(cloudRevisionRegistryRef.current.get(diagramId) > Number(entry.revision))) return entry;
      unconfirmedCloudRef.current.delete(diagramId);
      return null;
    };
    const isUnconfirmedAndUntouched = (snapshot) => {
      const entry = unconfirmedFor(cloudSessionRef.current.diagramId);
      return Boolean(entry) && isSameContent(entry.shown, snapshot.elements) && !hasUnsavedCloudState(cloudSaveStateRef.current.state);
    };
    // Todo is a separate workspace view. If its hidden canvas has temporarily
    // released the Excalidraw API, switch the tab state now and restore the
    // selected snapshot when the newly keyed canvas mounts.
    if (!apiRef.current) {
      // The editor that mounts for this tab puts its starting drawing on the canvas last, over anything set before.
      setSavedSketch(sketchOf(target.snapshot));
      activeCanvasIdRef.current = nextId;
      setActiveCanvasId(nextId);
      setActiveWorkspaceTabId(nextId);
      persistCanvasTabs(currentTabs);
      return;
    }
    if (!save) {
      if (cloudSaveTimerRef.current) window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
    } else if (!cloudSessionRef.current.active || cloudDetachedRef.current) {
      retryLocalSave();
    } else if (hasCloudSceneChange(currentSnapshot?.elements) && !isUnconfirmedAndUntouched(currentSnapshot)) {
      // With no element records at all there is nothing to flush; never let an
      // empty-canvas error abort the tab switch before any state is updated.
      const session = cloudSessionRef.current;
      const api = apiRef.current;
      const cloudDocument = createCloudDocument({
        api,
        elements: currentSnapshot.elements,
        appState: currentSnapshot.appState,
        metadata: { metadata: currentSnapshot.metadata, extensions: currentSnapshot.extensions, format: currentSnapshot.format },
        // Keep the Storyboards marker on the flushed document so leaving the tab never strips it.
        tab: currentTabs.find((tab) => tab.id === previousId) || null,
        allowEmpty: allowsEmptyCloudSave(currentSnapshot.elements),
      });
      if (cloudSaveTimerRef.current) window.clearTimeout(cloudSaveTimerRef.current);
      cloudSaveTimerRef.current = null;
      // What this tab was based on, read now: the request below replaces the shared record of it.
      const { baseTracker } = getOfflineLayer();
      const unconfirmed = unconfirmedFor(session.diagramId);
      const knownRevision = cloudRevisionRegistryRef.current.effective(session.diagramId, session.revision);
      const baseSigs = unconfirmed ? unconfirmed.sigs : baseTracker.sigsFor(session.diagramId);
      cloudSaveQueueRef.current = cloudSaveQueueRef.current.catch(() => {}).then(async () => {
        const latest = await workspaceClient.getDiagram(session.diagramId);
        const latestDiagram = latest?.diagram || latest;
        const revision = latestDiagram?.revision ?? latest?.revision ?? latest?.version ?? session.revision;
        let savedDocument = cloudDocument;
        // Someone else saved this diagram meanwhile: merge with their version instead of replacing it.
        if (unconfirmed || (baseSigs && Number(revision) > Number(knownRevision))) {
          const { document: remote } = normalizeCloudDiagramResponse(latest, session.diagramId);
          savedDocument = mergeScenes({ local: cloudDocument, remote, baseSigs }).document;
        }
        const result = await workspaceClient.saveDiagram(session.diagramId, revision, { ...savedDocument, activityHistory: chapterActivityStore.historyForSave(session.diagramId), activityUpdatedAt: chapterActivityStore.updatedAtForSave(session.diagramId) });
        chapterActivityStore.mergeServer(session.diagramId, result);
        session.revision = result?.revision ?? (typeof revision === "number" ? revision + 1 : revision);
        cloudRevisionRegistryRef.current.note(session.diagramId, session.revision);
        const mergedAny = savedDocument !== cloudDocument;
        const ownTab = canvasTabsRef.current.find((tab) => tab.id === previousId && isContentTab(tab));
        const merged = !mergedAny || ownTab ? null : { elements: savedDocument.elements, files: savedDocument.files || {} };
        unconfirmedCloudRef.current.delete(session.diagramId);
        baseTracker.note(session.diagramId, session.revision, savedDocument);
        if (mergedAny && ownTab) {
          // Words and drawing both came from the server: put them under what was changed here since.
          const open = activeCanvasIdRef.current === previousId;
          if (open) { flushOpenEditors(); if (cloudSessionRef.current.diagramId === session.diagramId) cloudSessionRef.current.revision = session.revision; }
          const tab = canvasTabsRef.current.find((item) => item.id === previousId);
          const local = { ...sceneOfTab(tab, open ? apiRef.current : null), extensions: withTabModeExtension(savedDocument.extensions, tab) };
          showTabContent?.(previousId, mergeScenes({ local, remote: savedDocument, baseSigs: documentSignatures(cloudDocument) }).document, local);
        }
        if (merged) {
          const fingerprint = sceneFingerprint(merged.elements, merged.files);
          cloudFingerprintsRef.current.set(session.diagramId, { saved: fingerprint, queued: fingerprint });
          const api = apiRef.current;
          // Back on this tab already: bring what came from the server into the open canvas, keeping newer edits.
          if (activeCanvasIdRef.current === previousId && cloudSessionRef.current.diagramId === session.diagramId && api?.updateScene) {
            cloudSessionRef.current.revision = session.revision;
            const { elements } = mergeElements({ local: api.getSceneElements?.() || [], remote: merged.elements, baseSigs: documentSignatures(cloudDocument) });
            api.updateScene({ elements: hydrateFilesSync(api, restoreElements(elements, null, { repairBindings: true }), merged.files).elements, captureUpdate: CaptureUpdateAction.NEVER });
          }
        }
        const savedTabs = canvasTabsRef.current.map((tab) => tab.id === previousId
          ? { ...tab, dirty: false, snapshot: { ...tab.snapshot, ...(merged || {}), cloudSession: { ...session }, cloudSaveState: { state: "saved", error: "" } } }
          : tab);
        canvasTabsRef.current = savedTabs;
        setCanvasTabs(savedTabs);
        saveCanvasTabs(savedTabs).catch(() => {});
      }).catch((error) => {
        // Not saved: the tab is still based on what it was based on before.
        baseTracker.noteSigs(session.diagramId, knownRevision, baseSigs);
        const failedTabs = canvasTabsRef.current.map((tab) => tab.id === previousId
          ? { ...tab, dirty: true, snapshot: { ...tab.snapshot, cloudSaveState: { state: "error", error: error.message || "Could not save this cloud canvas." } } }
          : tab);
        canvasTabsRef.current = failedTabs;
        setCanvasTabs(failedTabs);
        saveCanvasTabs(failedTabs).catch(() => {});
        showToast(error.message || "Could not save this cloud canvas.", "error");
      });
    }
    activeCanvasIdRef.current = nextId;
    setActiveCanvasId(nextId);
    setActiveWorkspaceTabId(nextId);
    persistCanvasTabs(currentTabs);
    applyCanvasTabSnapshot(target);
  }, [apiRef, captureCanvasTabSnapshot, persistCanvasTabs, applyCanvasTabSnapshot, retryLocalSave, setSavedSketch, showTabContent, showToast]);

  const selectWorkspaceTab = useCallback((tabId) => {
    if (String(tabId).startsWith("todo:")) {
      const canvasId = String(tabId).slice(5);
      if (canvasId !== activeCanvasIdRef.current) switchCanvasTab(canvasId);
      const nextTabs = canvasTabsRef.current.map((tab) => tab.id === canvasId ? { ...tab, todoTabOpen: true, todoTabActive: true } : { ...tab, todoTabActive: false });
      persistCanvasTabs(nextTabs);
      setActiveWorkspaceTabId(`todo:${canvasId}`);
      return;
    }
    if (tabId !== activeCanvasIdRef.current) switchCanvasTab(tabId);
    setActiveWorkspaceTabId(tabId);
    persistCanvasTabs(canvasTabsRef.current.map((tab) => tab.id === tabId ? { ...tab, todoTabActive: false } : tab));
  }, [persistCanvasTabs, switchCanvasTab]);

  const createCanvasTab = useCallback(({ name: requestedName, type: requestedType = "canvas", activate = true, gridSetup = true, markdownText, extra } = {}) => {
    const currentSnapshot = apiRef.current
      ? captureCanvasTabSnapshot()
      : (canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current)?.snapshot || null);
    const currentTabs = canvasTabsRef.current.map((tab) => tab.id === activeCanvasIdRef.current
      ? { ...tab, ...(currentSnapshot ? { snapshot: currentSnapshot } : {}) }
      : tab);
    const nextNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(tab.name.match(/Canvas (\d+)/)?.[1] || 0)), 0) + 1;
    const id = createCanvasTabId(currentTabs.map((tab) => tab.id));
    chapterActivityStore.forget(id); // never inherit a stale activity record
    const requestedMode = requestedType === "canvas" ? "infinity" : requestedType;
    const isSystemDesignTab = requestedMode === "system-design";
    const isFramesTab = requestedMode === "frames";
    const isThinkingTab = requestedMode === "thinking";
    const isMarkdownTab = requestedMode === "markdown";
    const isNetworkTab = requestedMode === "network";
    const nextSystemDesignNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^System Design (\d+)$/)?.[1] || 0)), 0) + 1;
    const nextNetworkNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^Network (\d+)$/)?.[1] || 0)), 0) + 1;
    const nextMarkdownNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^(?:Markdown|Notebook) (\d+)$/)?.[1] || 0)), 0) + 1;
    const nextThinkingNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^(?:Thinking Board|Brainstorm) (\d+)$/)?.[1] || 0)), 0) + 1;
    // Storyboards keep their own counter; legacy "Frames N" tabs count too so numbers never repeat.
    const nextStoryboardNumber = currentTabs.reduce((max, tab) => Math.max(max, Number(String(tab.name || "").match(/^(?:Frames|Storyboards?) (\d+)$/)?.[1] || 0)), 0) + 1;
    // A Storyboards (stored as "frames") board opens with "Frame 1" centred in the viewport instead of an empty void.
    const framesScaffold = isFramesTab ? createFramesScaffold(apiRef.current?.getAppState?.() || {}) : null;
    const nextTab = {
      id,
      name: requestedName || (isSystemDesignTab ? `System Design ${nextSystemDesignNumber}` : isFramesTab ? `Storyboard ${nextStoryboardNumber}` : isThinkingTab ? `Brainstorm ${nextThinkingNumber}` : isMarkdownTab ? `Notebook ${nextMarkdownNumber}` : isNetworkTab ? `Network ${nextNetworkNumber}` : `Canvas ${nextNumber}`),
      type: requestedType,
      mode: requestedMode,
      ...createTabDates(), todoItems: [], todoTabOpen: false, todoTabActive: false, dirty: false,
      // A blank Infinity canvas asks which background grid it should use the first time it is shown.
      ...(requestedMode === "infinity" && gridSetup ? { gridSetupPending: true } : {}),
      ...(isMarkdownTab ? { markdownDoc: createMarkdownDoc({ title: requestedName || `Notebook ${nextMarkdownNumber}`, ...(typeof markdownText === "string" ? { text: markdownText } : {}) }) } : {}),
      ...(isNetworkTab ? { networkLab: createLab({ title: requestedName || `Network ${nextNetworkNumber}` }) } : {}),
      // Extra tab fields set at creation, e.g. `notionLive` for a document opened from Notion (see features/notion/notionLive.js).
      ...(isThinkingTab ? { thinkingBoard: createThinkingBoard({ title: requestedName || `Brainstorm ${nextThinkingNumber}` }) } : {}),
      ...(extra && typeof extra === "object" ? extra : {}),
      snapshot: {
        elements: framesScaffold?.elements || [],
        appState: { viewBackgroundColor: newCanvasBackground(apiRef.current?.getAppState?.()), ...(framesScaffold?.appState || {}) },
        files: {}, metadata: {}, extensions: {}, format: "excalidraw",
        systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE, ...(isSystemDesignTab ? { active: true } : {}) },
        file: null, cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
        cloudDetached: true, cloudSaveState: { state: "inactive", error: "" }, cloudDocumentName: "Cloud diagram",
      },
    };
    const nextTabs = [...currentTabs, nextTab];
    persistCanvasTabs(nextTabs);
    if (activate) switchCanvasTab(id); // activate:false adds the tab in the background (e.g. a diagram embedded from a document)
    return id; // callers that want to link to the new tab need its id
  }, [apiRef, captureCanvasTabSnapshot, persistCanvasTabs, switchCanvasTab]);

  // Recent files open in their own tab. `focusExisting` jumps to a tab that
  // already holds the file (no duplicate); `create` adds a fresh, active tab
  // and leaves every other tab (including the previously active one) intact.
  useEffect(() => {
    if (!recentFileTabsRef) return undefined;
    const holdsFile = (file, recentId) => Boolean(file && (file.id === recentId || file.recentId === recentId));
    recentFileTabsRef.current = {
      focusExisting: (recentId) => {
        if (!recentId) return false;
        const activeId = activeCanvasIdRef.current;
        if (holdsFile(currentFileRef.current, recentId)) return true; // already the active tab
        const match = canvasTabsRef.current.find((tab) => tab.id !== activeId && holdsFile(tab.snapshot?.file, recentId));
        if (!match) return false;
        switchCanvasTab(match.id);
        return true;
      },
      active: () => canvasTabsRef.current.find((tab) => tab.id === activeCanvasIdRef.current) || null,
      // Also while it is still loading.
      holdsCloudFile: () => Boolean(cloudSessionRef.current.active && !cloudDetachedRef.current)
        || Boolean(cloudRestoringTabIdRef.current && cloudRestoringTabIdRef.current === activeCanvasIdRef.current),
      openMarkdown: (name, text) => {
        const id = createCanvasTab({ name: markdownTabName(name), type: "markdown", markdownText: cleanMarkdown(text) });
        showToast(`Opened ${name}`);
        return id;
      },
      create: (name, { type = "canvas", mode: _mode, ...extra } = {}) => {
        if (!apiRef.current) return false;
        const label = String(name || "").replace(/\.(excalidraw|sketchizi)(\.json)?$|\.json$/i, "").trim();
        // The caller loads the file next. Every tab gets an editor of its own, which starts with the tab's own (empty)
        // content, so the file has to wait for it.
        return new Promise((resolve) => {
          let id = "";
          tabShownRef.current = () => resolve(activeCanvasIdRef.current === id); // never into another tab, opened meanwhile
          id = createCanvasTab({ name: label || undefined, type, gridSetup: false, extra });
        });
      },
    };
    return () => { recentFileTabsRef.current = null; };
  }, [recentFileTabsRef, apiRef, activeCanvasIdRef, canvasTabsRef, currentFileRef, switchCanvasTab, createCanvasTab, showToast]);

  useEffect(() => {
    const createCanvasFromShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "n") return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true'], .monaco-editor, .cm-editor")) return;
      event.preventDefault();
      event.stopPropagation();
      // Holding Ctrl+N fires auto-repeat keydowns; only the first one opens a tab.
      if (event.repeat) return;
      createCanvasTab();
    };
    window.addEventListener("keydown", createCanvasFromShortcut, true);
    return () => window.removeEventListener("keydown", createCanvasFromShortcut, true);
  }, [createCanvasTab]);

  // Closing the final tab returns to the welcome screen. The live scene, cloud
  // binding and active id are all cleared so nothing from the closed canvas
  // stays visible or keeps saving in the background.
  const returnToWelcomeScreen = useCallback(() => {
    if (canvasTabsSaveTimerRef.current) {
      window.clearTimeout(canvasTabsSaveTimerRef.current);
      canvasTabsSaveTimerRef.current = null;
    }
    if (canvasTabsIdleSaveRef.current !== null) {
      window.cancelIdleCallback?.(canvasTabsIdleSaveRef.current);
      canvasTabsIdleSaveRef.current = null;
    }
    // Detach first so clearing the scene below cannot queue an empty save.
    cloudDetachedRef.current = true;
    setCloudDetached(true);
    cloudSceneReadyRef.current = false;
    cloudSessionRef.current = { active: false, diagramId: "", projectId: "", revision: null, name: "" };
    setCloudSaveState({ state: "inactive", error: "" });
    documentMetadataRef.current = { metadata: {}, extensions: {}, format: "excalidraw" };
    const liveApi = apiRef.current;
    liveApi?.updateScene?.({
      elements: [],
      appState: { ...liveApi.getAppState?.(), selectedElementIds: {}, selectedGroupIds: {}, selectedLinearElement: null },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    liveApi?.history?.clear?.();
    setSavedSketch(null);
    // The stored legacy sketch must go too, or a refresh would restore it as if it were an open canvas.
    clearSketch().catch(() => {});
    setCurrentFile(null);
    canvasTabsRef.current = [];
    activeCanvasIdRef.current = "";
    setCanvasTabs([]);
    setActiveCanvasId("");
    setActiveWorkspaceTabId("");
    // The canvas unmounts with no active tab; release the API handle so no
    // effect keeps talking to the discarded editor instance.
    handleExcalidrawAPI(null);
    // Return to the editor's welcome chooser in place; no navigation is needed.
    startupChoiceMadeRef.current = false;
    setStartupChooserOpen(true);
    setCloseTabPrompt(null);
    saveCanvasTabs([]).catch((error) => {
      logger.warn("The empty canvas workspace could not be saved", { category: "persistence", error });
    });
  }, [handleExcalidrawAPI, setCurrentFile, setSavedSketch]);

  const commitClosedTabs = useCallback((next) => {
    closedTabsRef.current = next;
    setClosedTabs(next);
    saveClosedTabs(next).catch((error) => {
      logger.warn("Recently closed canvases could not be saved", { category: "persistence", error });
    });
  }, []);

  // Every stored entry counts: entries past the usual cap were kept on purpose (see pushClosedTab).
  const adoptClosedTabs = useCallback((stored) => {
    const seen = new Set(closedTabsRef.current.map((item) => item.closedId));
    const merged = normalizeClosedTabs([...closedTabsRef.current, ...stored.filter((item) => item && !seen.has(item.closedId)).map(tabWithoutPages)], MAX_PROTECTED_CLOSED_TABS);
    closedTabsRef.current = merged;
    setClosedTabs(merged);
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadClosedTabs().then((stored) => {
      if (cancelled) return;
      adoptClosedTabs(stored);
    }).catch((error) => {
      logger.warn("Recently closed canvases could not be restored", { category: "persistence", error });
    });
    return () => { cancelled = true; };
  }, []);

  // Serialize the tab (live scene for the active tab) into the closed-tab store
  // before it is removed. Returns null for empty canvases, which need no recovery.
  const archiveClosedTab = useCallback((tabId) => {
    const tab = canvasTabsRef.current.find((item) => item.id === tabId);
    if (!tab) return null;
    const liveSnapshot = tabId === activeCanvasIdRef.current && apiRef.current ? captureCanvasTabSnapshot() : null;
    const record = buildClosedTabRecord(tab, liveSnapshot || tab.snapshot);
    if (!record) return null;
    // Tabs that a document still embeds or links to are kept past the normal 15-item cap, so those embeds stay recoverable.
    commitClosedTabs(pushClosedTab(closedTabsRef.current, record, undefined, referencedTabIds(canvasTabsRef.current)));
    return record;
  }, [captureCanvasTabSnapshot, commitClosedTabs]);

  const dismissClosedTabToast = useCallback(() => {
    if (closedTabToastTimerRef.current) window.clearTimeout(closedTabToastTimerRef.current);
    closedTabToastTimerRef.current = null;
    setClosedTabToast(null);
  }, []);

  const showClosedTabToast = useCallback((record) => {
    if (closedTabToastTimerRef.current) window.clearTimeout(closedTabToastTimerRef.current);
    // Documents that embed or link this canvas keep working: they show its saved copy until it is restored.
    const usedBy = new Set(backlinksFor(buildLinkIndex(canvasTabsRef.current), record.originalId).map((l) => l.sourceTabId)).size;
    setClosedTabToast({ closedId: record.closedId, name: record.name, usedBy, id: Date.now() });
    closedTabToastTimerRef.current = window.setTimeout(() => {
      closedTabToastTimerRef.current = null;
      setClosedTabToast(null);
    }, 6000);
  }, []);

  // Reopen a specific closed tab, or the most recently closed one.
  const reopenClosedTab = useCallback((closedId) => {
    const list = closedTabsRef.current;
    const record = closedId ? list.find((item) => item.closedId === closedId) : list[0];
    const currentTabs = canvasTabsRef.current;
    const restored = restoreClosedTab(record, currentTabs.map((tab) => tab.id));
    if (!restored) {
      showToast("No recently closed canvas to reopen", "error");
      return false;
    }
    const activeId = activeCanvasIdRef.current;
    const currentSnapshot = apiRef.current && activeId
      ? captureCanvasTabSnapshot()
      : (currentTabs.find((tab) => tab.id === activeId)?.snapshot || null);
    const syncedTabs = currentTabs.map((tab) => tab.id === activeId && currentSnapshot ? { ...tab, snapshot: currentSnapshot } : tab);
    persistCanvasTabs([...syncedTabs, restored]);
    commitClosedTabs(removeClosedTab(list, record.closedId));
    startupChoiceMadeRef.current = true;
    setStartupChooserOpen(false);
    dismissClosedTabToast();
    switchCanvasTab(restored.id);
    showToast(`Reopened “${restored.name}” as a browser draft`);
    return true;
  }, [captureCanvasTabSnapshot, commitClosedTabs, dismissClosedTabToast, persistCanvasTabs, showToast, switchCanvasTab]);

  // Open a scene (shapes + files) as a brand-new, editable canvas tab. Used to pull a diagram out of a document when its
  // source canvas no longer exists. The scene is copied, so nothing is linked back to the document.
  // Returns the new tab's id (truthy) or false. `asCopy: false` names it after the picture instead of "… (copy)".
  const openSceneAsNewCanvas = useCallback(({ name, scene, asCopy = true }) => {
    if (!scene?.elements?.length) return false;
    const currentTabs = canvasTabsRef.current;
    const activeId = activeCanvasIdRef.current;
    const currentSnapshot = apiRef.current && activeId
      ? captureCanvasTabSnapshot()
      : (currentTabs.find((tab) => tab.id === activeId)?.snapshot || null);
    const syncedTabs = currentTabs.map((tab) => tab.id === activeId && currentSnapshot ? { ...tab, snapshot: currentSnapshot } : tab);
    const id = createCanvasTabId(syncedTabs.map((tab) => tab.id));
    const base = String(name || "Diagram").trim() || "Diagram";
    const taken = new Set(syncedTabs.map((tab) => tab.name));
    let label = asCopy ? `${base} (copy)` : base;
    for (let n = 2; taken.has(label); n += 1) label = asCopy ? `${base} (copy ${n})` : `${base} ${n}`;
    const nextTab = {
      id, name: label, type: "canvas", mode: "infinity",
      ...createTabDates(), todoItems: [], todoTabOpen: false, todoTabActive: false, dirty: true,
      snapshot: {
        elements: scene.elements,
        appState: sanitizeTabAppState({ ...(scene.appState || {}), viewBackgroundColor: scene.appState?.viewBackgroundColor || "#ffffff" }),
        files: scene.files || {}, metadata: {}, extensions: {}, format: "excalidraw",
        systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE },
        file: null, cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
        cloudDetached: true, cloudSaveState: { state: "inactive", error: "" }, cloudDocumentName: "Cloud diagram",
      },
    };
    persistCanvasTabs([...syncedTabs, nextTab]);
    switchCanvasTab(id);
    showToast(`Opened “${label}” as a new canvas`);
    return id;
  }, [captureCanvasTabSnapshot, persistCanvasTabs, showToast, switchCanvasTab]);

  const deleteClosedTab = useCallback((closedId) => {
    const removed = closedTabsRef.current.find((item) => item?.closedId === closedId);
    commitClosedTabs(removeClosedTab(closedTabsRef.current, closedId));
    // Permanently deleted: archive its Notion publishing links (Notion pages are never deleted).
    if (removed?.originalId) archiveDeletedDocument(`local:${removed.originalId}`);
  }, [commitClosedTabs]);

  const clearClosedTabs = useCallback(() => {
    dismissClosedTabToast();
    const removed = closedTabsRef.current;
    commitClosedTabs([]);
    for (const item of removed) if (item?.originalId) archiveDeletedDocument(`local:${item.originalId}`);
  }, [commitClosedTabs, dismissClosedTabToast]);

  useEffect(() => {
    const reopenFromShortcut = (event) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.key.toLowerCase() !== "t") return;
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true'], .monaco-editor, .cm-editor")) return;
      // Some browsers reserve this chord for their own tabs; where the page does
      // receive it, claim it. The tab "+" menu and command palette are the fallback.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      reopenClosedTab();
    };
    window.addEventListener("keydown", reopenFromShortcut, true);
    return () => window.removeEventListener("keydown", reopenFromShortcut, true);
  }, [reopenClosedTab]);

  const performCloseCanvasTab = useCallback((tabId, { keepDraft = true, save = true } = {}) => {
    const currentTabs = canvasTabsRef.current;
    const tabIndex = currentTabs.findIndex((tab) => tab.id === tabId);
    if (tabIndex < 0) return;
    const remainingTabs = currentTabs.filter((item) => item.id !== tabId);
    const isActive = tabId === activeCanvasIdRef.current;

    // Archive before anything is cleared or switched so the live scene is intact.
    const archived = keepDraft ? archiveClosedTab(tabId) : null;
    if (archived) showClosedTabToast(archived);

    if (remainingTabs.length === 0) {
      returnToWelcomeScreen();
      return;
    }

    if (isActive) {
      const nextActive = currentTabs[tabIndex - 1] || remainingTabs[0];
      // Switching first captures and persists the live scene before removal.
      switchCanvasTab(nextActive.id, { save });
    }
    // switchCanvasTab updates the manifest (for example it clears the next
    // tab's todoTabActive). Re-derive the remaining tabs from the live manifest
    // instead of persisting the copy taken before the switch.
    persistCanvasTabs(isActive ? canvasTabsRef.current.filter((item) => item.id !== tabId) : remainingTabs);
    // The archived draft already carries the snapshot (with its tool presets).
    toolStyles.forgetCanvas(tabId);
    setCloseTabPrompt(null);
  }, [archiveClosedTab, persistCanvasTabs, returnToWelcomeScreen, showClosedTabToast, switchCanvasTab, toolStyles]);

  // Its content is safe in a file. A copy is only kept while another document shows this tab.
  const closeSavedTab = useCallback((tabId) => performCloseCanvasTab(tabId, { keepDraft: referencedTabIds(canvasTabsRef.current).has(tabId) }), [performCloseCanvasTab]);
  const settleBrowserFileRef = useRef(null);

  // Signed out by choice: the account's files leave the screen, as the next person at this computer is not their owner.
  // A file with work the server does not have yet stays open, and so does anything that is not in the account.
  useEffect(() => {
    const onAuthChanged = async ({ detail }) => {
      if (!detail?.signedOut) return;
      clearWorkspaceCache(CLOUD_PROVIDER_KEY);
      if (!canvasTabsRestoredRef.current) return;
      const unsent = await getOfflineLayer().outbox.list().then((entries) => new Set(entries.map((entry) => entry.diagramId)), () => null);
      if (!unsent) return;
      const stateOf = (tab) => (tab.id === activeCanvasIdRef.current ? cloudSaveStateRef.current.state : tab.snapshot?.cloudSaveState?.state);
      const inRoom = (tab) => roomTabIdRef?.current === tab.id && roomTabIdRef.live?.();
      const done = canvasTabsRef.current.filter((tab) => {
        const session = tab.id === activeCanvasIdRef.current ? cloudSessionRef.current : tab.snapshot?.cloudSession;
        return session?.active && session.diagramId && tabBelongsToProvider(tab, CLOUD_PROVIDER_KEY)
          && stateOf(tab) === "saved" && !unsent.has(session.diagramId) && !inRoom(tab);
      }).map((tab) => tab.id);
      // The open one last, so that no other of them is shown in between.
      done.sort((a, b) => Number(a === activeCanvasIdRef.current) - Number(b === activeCanvasIdRef.current));
      done.forEach((id) => performCloseCanvasTab(id, { keepDraft: false, save: false }));
    };
    window.addEventListener("sketchizi:auth-changed", onAuthChanged);
    return () => window.removeEventListener("sketchizi:auth-changed", onAuthChanged);
  }, [activeCanvasIdRef, canvasTabsRef, cloudSessionRef, performCloseCanvasTab, roomTabIdRef]);

  // Closing a cloud file asks only when the server really does not have everything: what is still on its way is sent first.
  const closingCloudTabsRef = useRef(new Set());
  const closeCloudTab = useCallback(async (tabId) => {
    if (closingCloudTabsRef.current.has(tabId)) return;
    closingCloudTabsRef.current.add(tabId);
    const notice = window.setTimeout(() => showToast("Saving to the cloud before closing…"), 500);
    try {
      let saved = tabId === activeCanvasIdRef.current && await settleCloudSave();
      // A tab in the background is sent when it is left; its own state tells how that went.
      for (let tries = 0; !saved && tabId !== activeCanvasIdRef.current && tries < 80; tries += 1) {
        const tab = canvasTabsRef.current.find((item) => item.id === tabId);
        const state = tab?.snapshot?.cloudSaveState?.state;
        saved = Boolean(tab) && !tab.dirty && !isCloudBehind(state);
        if (saved || !["pending", "saving"].includes(state)) break;
        await new Promise((resolve) => { window.setTimeout(resolve, 100); });
      }
      const tab = canvasTabsRef.current.find((item) => item.id === tabId);
      if (!tab) return;
      if (saved || skipDraftPromptRef.current) { performCloseCanvasTab(tabId); return; }
      setDontAskDraftChecked(false);
      setCloseTabPrompt({ tabId, name: tab.name, isActive: tabId === activeCanvasIdRef.current, cloudBacked: true, fileBacked: false });
    } finally {
      window.clearTimeout(notice);
      closingCloudTabsRef.current.delete(tabId);
    }
  }, [activeCanvasIdRef, canvasTabsRef, performCloseCanvasTab, setCloseTabPrompt, setDontAskDraftChecked, settleCloudSave, showToast, skipDraftPromptRef]);

  const closeCanvasTab = useCallback((tabId) => {
    if (tabId === activeCanvasIdRef.current) flushOpenEditors(); // words typed just now count as well
    const currentTabs = canvasTabsRef.current;
    const tab = currentTabs.find((item) => item.id === tabId);
    if (!tab) return;
    // Pinned tabs cannot be closed by accident; unpin first.
    if (tab.pinned) {
      showToast("Unpin this tab before closing it");
      return;
    }
    if (roomTabIdRef?.current === tabId && roomTabIdRef.live?.()) {
      showToast("This tab is in a shared session. Leave or end the session before closing it");
      return;
    }
    const isActive = tabId === activeCanvasIdRef.current;
    // The live scene of the open tab, or what is stored of a background tab.
    const snapshot = isActive && apiRef.current ? captureCanvasTabSnapshot() : tab.snapshot;
    if (snapshot?.cloudSession?.active && snapshot.cloudSession.diagramId && snapshot.cloudDetached !== true) {
      closeCloudTab(tabId);
      return;
    }
    const sceneElements = isActive
      ? (apiRef.current?.getSceneElements?.() || snapshot?.elements || [])
      : (Array.isArray(snapshot?.elements) ? snapshot.elements : []);
    const hasDocumentUnsavedChanges = Boolean(snapshot?.fileDirty || snapshot?.documentDirty || (isActive && canvasSnapshotStateRef.current?.documentDirty));
    // A persisted dirty bit can be left behind by Excalidraw's first onChange.
    // Look at the actual scene before treating it as an unsaved edit.
    const pristine = isPristineCanvas({
      tab: { ...tab, dirty: false },
      snapshot,
      elements: sceneElements,
      dirty: hasDocumentUnsavedChanges,
    });
    const fileBacked = isTabBackedByFileOrCloud(snapshot);
    // `tab.dirty` also means "not yet autosaved in this browser". For a tab with a file, only a difference from that file
    // counts, or closing a file that was just opened would warn about changes nobody made.
    const comparedWithFile = fileBacked && typeof snapshot?.fileDirty === "boolean";
    const hasUnsavedChanges = hasDocumentUnsavedChanges || (Boolean(tab.dirty) && !pristine && !comparedWithFile);
    // A clean file-backed canvas can close directly. Unbacked content
    // still needs the recovery choice even if its dirty bit has not propagated.
    const needsCloseConfirmation = !pristine && (!fileBacked || hasUnsavedChanges);
    // A tab saved in this browser has its file: that is brought up to date, and nothing needs asking.
    if (tab.browserFileId && !snapshot?.file?.handle) {
      settleBrowserFileRef.current(tabId).then((saved) => {
        if (saved) closeSavedTab(tabId);
        else setCloseTabPrompt({ tabId, name: tab.name, isActive, cloudBacked: false, fileBacked });
      });
      return;
    }
    if (needsCloseConfirmation && !skipDraftPromptRef.current) {
      setDontAskDraftChecked(false);
      setCloseTabPrompt({ tabId, name: tab.name, isActive, cloudBacked: false, fileBacked });
      return;
    }
    performCloseCanvasTab(tabId);
  }, [captureCanvasTabSnapshot, closeCloudTab, closeSavedTab, performCloseCanvasTab, showToast]);

  // "Save to file" from the close prompt. Only close once the canvas is really
  // linked to a file; a cancelled picker leaves the tab open. The archive made
  // on close means nothing is lost either way.
  const saveAndCloseTab = useCallback(async (prompt) => {
    setCloseTabPrompt(null);
    if (!prompt.isActive) {
      switchCanvasTab(prompt.tabId);
      showToast(`Save “${prompt.name}” to a file, then close it again`);
      return;
    }
    await fileActionsRef.current.saveCurrentDrawing?.();
    if (currentFileRef.current && activeCanvasIdRef.current === prompt.tabId) performCloseCanvasTab(prompt.tabId);
    else showToast("Canvas not saved to a file, so it was left open", "error");
  }, [currentFileRef, fileActionsRef, performCloseCanvasTab, showToast, switchCanvasTab]);

  useEffect(() => {
    if (!closeTabPrompt) return undefined;
    return closeOnEscape(() => setCloseTabPrompt(null));
  }, [closeTabPrompt]);

  const reorderCanvasTabs = useCallback((sourceId, targetId) => {
    const current = [...canvasTabsRef.current];
    const from = current.findIndex((tab) => tab.id === sourceId);
    const to = current.findIndex((tab) => tab.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = current.splice(from, 1);
    current.splice(to, 0, moved);
    // persistCanvasTabs regroups pinned tabs, so a drag can never carry a tab
    // across the pinned / unpinned boundary.
    persistCanvasTabs(current);
  }, [persistCanvasTabs]);

  // Pin or unpin a canvas tab. Returns { status } where status is "pinned",
  // "unpinned", "limit" (already at the cap) or "missing", so the tab bar can
  // react to a refused pin by highlighting the pin badges.
  const togglePinCanvasTab = useCallback((tabId) => {
    const result = togglePinTab(canvasTabsRef.current, tabId);
    if (result.status === "limit") {
      showToast(PIN_LIMIT_MESSAGE);
      return result;
    }
    if (result.status === "pinned" || result.status === "unpinned") persistCanvasTabs(result.tabs);
    return result;
  }, [persistCanvasTabs, showToast]);

  // Refreshes every open cloud canvas after the tabs are on screen, not only the active one: tabs must be current
  // after a full reload, but a slow or sleeping server must not hold the whole app back.
  const refreshCloudTabs = useCallback((loadingDiagramId, onlyDiagramId = "") => {
    // Only canvases that belong to the ACTIVE provider. The others are kept exactly as saved: never closed, never
    // refreshed from, and never saved to, a provider that did not issue their diagram id.
    const activeProviderKey = resolveRemoteTarget().key;
    const offline = getOfflineLayer();
    const { baseTracker } = offline;
    // Edits an earlier page could not send. Read before this page can queue edits of its own.
    const readUnsent = async (diagramId) => {
      try {
        await offline.restoreKept();
        const scope = await offline.getScope();
        return scope ? await offline.outbox.getSave(scope, diagramId) : null;
      } catch { return null; }
    };
    for (const tab of canvasTabsRef.current) {
      const session = tab.snapshot?.cloudSession;
      if (!session?.active || !session.diagramId || session.diagramId === loadingDiagramId) continue;
      if (onlyDiagramId && session.diagramId !== onlyDiagramId) continue;
      if (!tabBelongsToProvider(tab, activeProviderKey)) continue;
      const startState = tab.snapshot.cloudSaveState?.state;
      if (hasUnsavedCloudState(startState)) continue;
      const { diagramId } = session;
      const ownContent = isContentTab(tab) ? contentOf(tab) : null;
      const shown = restoreElements(tab.snapshot.elements || [], null, { repairBindings: true });
      const shownRevision = session.revision;
      // What this device last knew to be on the server: the starting point for merging an edit made before the reply.
      const entry = { revision: shownRevision, shown, sigs: startState === "saved" ? documentSignatures({ elements: shown, extensions: withTabModeExtension({}, tab) }) : null };
      baseTracker.noteSigs(diagramId, shownRevision, entry.sigs);
      unconfirmedCloudRef.current.set(diagramId, entry);
      const update = (patch) => {
        const next = canvasTabsRef.current.map((item) => (item.id === tab.id ? patch(item) : item));
        canvasTabsRef.current = next;
        setCanvasTabs(next);
        saveCanvasTabs(next).catch(() => {});
      };
      // The live editor holds this diagram (not merely: its tab is selected and still mounting).
      const isLive = () => activeCanvasIdRef.current === tab.id && Boolean(apiRef.current)
        && cloudSessionRef.current.active && cloudSessionRef.current.diagramId === diagramId;
      const readCurrent = (current) => (isLive()
        ? { elements: apiRef.current.getSceneElementsIncludingDeleted?.() || [], state: cloudSaveStateRef.current.state }
        : { elements: current.snapshot?.elements || [], state: current.snapshot?.cloudSaveState?.state });
      readUnsent(diagramId).then((unsent) => {
        if (unsent) {
          entry.sigs = unsent.baseSigs || null;
          baseTracker.noteSigs(diagramId, shownRevision, entry.sigs);
        }
        return workspaceClient.getDiagram(diagramId);
      }).then((result) => {
        const { diagram, document, name } = normalizeCloudDiagramResponse(result, diagramId, { fallbackName: session.name || tab.name });
        chapterActivityStore.mergeServer(diagram.id || diagramId, diagram);
        const current = canvasTabsRef.current.find((item) => item.id === tab.id);
        if (!current || current.snapshot?.cloudSession?.diagramId !== diagramId) return;
        const registry = cloudRevisionRegistryRef.current;
        const revision = diagram.revision ?? result?.revision ?? result?.version;
        const remoteElements = restoreElements(document.elements, null, { repairBindings: true });
        const now = readCurrent(current);
        if (ownContent !== null && isLive()) flushTabContentSave?.();
        // Edited here since: the next save finds the newer version and merges both.
        const edited = ownContent !== null && (startState === "error" || contentOf(canvasTabsRef.current.find((item) => item.id === tab.id)) !== ownContent);
        const plan = edited ? "keep" : planCloudRefresh({
          shownElements: shown, currentElements: now.elements, remoteElements,
          startState, currentState: now.state, knownRevision: registry.get(diagramId), remoteRevision: revision,
        });
        if (plan === "ignore") { unconfirmedCloudRef.current.delete(diagramId); return; }
        if (plan === "keep") {
          if (Number(revision) === Number(shownRevision)) { unconfirmedCloudRef.current.delete(diagramId); return; }
          // The server moved on too. The read above made its version the merge base, which would make everything
          // new there look deleted here: put the real starting point back so the next save merges both.
          baseTracker.noteSigs(diagramId, shownRevision, entry.sigs);
          return;
        }
        unconfirmedCloudRef.current.delete(diagramId);
        registry.note(diagramId, revision);
        const live = isLive();
        const nextName = current.name === tab.name ? name : current.name;
        const nextSession = {
          ...session, active: true, diagramId: diagram.id || diagramId, projectId: diagram.projectId || session.projectId,
          revision: revision ?? session.revision, name,
        };
        const view = live ? sanitizeTabAppState(apiRef.current.getAppState?.()) : {};
        const refreshed = withCurrentName({
          ...current,
          name: nextName,
          dirty: false,
          snapshot: {
            ...current.snapshot,
            ...(plan === "replace" ? {
              elements: document.elements,
              appState: { ...(document.appState || {}), ...(live ? { scrollX: view.scrollX, scrollY: view.scrollY, zoom: view.zoom } : {}) },
            } : {}),
            files: { ...(plan === "same" ? current.snapshot.files : {}), ...(document.files || {}) },
            metadata: document.metadata || {},
            extensions: document.extensions || {},
            format: document.format || diagram.format || "excalidraw",
            cloudSession: nextSession,
            cloudDetached: false,
            cloudSaveState: { state: "saved", error: "" },
            cloudDocumentName: name,
          },
        });
        update(() => refreshed);
        if (ownContent !== null) showTabContent?.(tab.id, document, { extensions: withTabModeExtension({}, current) });
        if (plan === "replace") cloudFingerprintsRef.current.delete(diagramId);
        if (!live) return;
        if (plan === "replace") { applyCanvasTabSnapshot(refreshed); return; }
        // Same drawing: leave the canvas alone, only fill in images this device did not have.
        const api = apiRef.current;
        const hydrated = hydrateFilesSync(api, now.elements, document.files || {});
        if (hydrated.elements.some((element, index) => element !== now.elements[index])) {
          api.updateScene({ elements: hydrated.elements, captureUpdate: CaptureUpdateAction.NEVER });
        }
        documentMetadataRef.current = { metadata: refreshed.snapshot.metadata, extensions: refreshed.snapshot.extensions, format: refreshed.snapshot.format };
        Object.assign(cloudSessionRef.current, nextSession);
        setCloudDocumentName(name);
        setCloudSaveState({ state: "saved", error: "" });
      }).catch((error) => {
        logger.warn("A cloud canvas could not be refreshed during startup", { category: "persistence", diagramId, error });
        const current = canvasTabsRef.current.find((item) => item.id === tab.id);
        if (!current || current.snapshot?.cloudSession?.diagramId !== diagramId || hasUnsavedCloudState(readCurrent(current).state)) return;
        // Keep the cached copy, but make the failure visible instead of
        // presenting stale content as if it were current.
        const failed = { cloudSaveState: { state: "error", error: "Could not refresh this diagram from Saved Files. Showing the last cached copy." } };
        update((item) => ({ ...item, snapshot: { ...item.snapshot, ...failed } }));
        if (isLive()) setCloudSaveState(failed.cloudSaveState);
      });
    }
  }, [apiRef, applyCanvasTabSnapshot]);

  useEffect(() => {
    // With no saved tab there is no canvas to wait for.
    if (!sketchReady || !startupTabs || (!apiReady && !startupTabs.empty) || canvasTabsRestoredRef.current) return;
    const { stored, empty, failed } = startupTabs;
    if (!failed) {
      // Record each canvas's storage provider first (unstamped legacy canvases are Cloud canvases).
      registerTabOwners(stored);
      if (Array.isArray(stored) && stored.length) {
        // useWorkspaceTabState already put these tabs on screen, and the effect above loaded the active one.
        saveCanvasTabs(canvasTabsRef.current).catch(() => {});
      } else if (empty) {
        // The saved manifest is an explicit empty list: the previous session ended with no open tab (the last one
        // was closed). Honour that and land on the welcome page instead of inventing a fresh "Canvas 1".
        // A leftover legacy sketch would otherwise count as restored content and suppress the chooser.
        setSavedSketch(null);
        clearSketch().catch(() => {});
        startupChoiceMadeRef.current = false;
        setStartupChooserOpen(true);
      } else {
        const initial = {
          id: "canvas-1", name: "Canvas 1", ...createTabDates(), todoItems: [], todoTabOpen: false, todoTabActive: false, dirty: false,
          snapshot: captureCanvasTabSnapshot(),
        };
        // A direct cloud open needs no empty local placeholder. Preserve a
        // legacy local drawing when there is real content to restore.
        const initialTabs = cloudDiagramId && !initial.snapshot.elements.some((element) => !element.isDeleted)
          ? []
          : [initial];
        canvasTabsRef.current = initialTabs;
        setCanvasTabs(initialTabs);
        if (initialTabs.length) saveCanvasTabs(initialTabs).catch(() => {});
      }
      if (cloudDiagramId) {
        // Reopening a cloud URL should focus the tab already holding that
        // cloud document instead of creating another tab for the same file.
        const existingCloudTab = canvasTabsRef.current.find(
          (tab) => tab.snapshot?.cloudSession?.active
            && tab.snapshot.cloudSession.diagramId === cloudDiagramId,
        );
        if (existingCloudTab) {
          const focusedTabs = canvasTabsRef.current.map((tab) => ({
            ...tab,
            active: tab.id === existingCloudTab.id,
          }));
          canvasTabsRef.current = focusedTabs;
          setCanvasTabs(focusedTabs);
          if (activeCanvasIdRef.current !== existingCloudTab.id) {
            cloudHydrationPendingTabIdRef.current = existingCloudTab.id;
          }
          activeCanvasIdRef.current = existingCloudTab.id;
          cloudRestoringTabIdRef.current = existingCloudTab.id;
          setActiveCanvasId(existingCloudTab.id);
          setActiveWorkspaceTabId(existingCloudTab.id);
          // Reopening a cloud URL must always hydrate from the server. The
          // startup refresh above is best-effort; if it failed, trusting this
          // cached tab would leave its placeholder name and stale/empty scene
          // in place forever. Restore the cached snapshot for continuity, then
          // detach its session so the cloud-load effect fetches the requested
          // diagram and replaces it with the authoritative document.
          applyCanvasTabSnapshot(existingCloudTab);
          cloudLoadStartedRef.current = false;
          cloudSceneReadyRef.current = false;
          cloudSessionRef.current = { active: false, diagramId: "", projectId: "", revision: null, name: "" };
          cloudDetachedRef.current = true;
          setCloudDetached(true);
          setCloudSaveState({ state: "loading", error: "" });
          saveCanvasTabs(focusedTabs).catch(() => {});
        } else {
          const api = apiRef.current;
          const nextCloudTab = {
          id: `cloud-${cloudDiagramId}-${Date.now()}`,
          name: "Cloud diagram",
          ...createTabDates(),
          dirty: false,
          snapshot: {
            elements: [],
            appState: { viewBackgroundColor: api?.getAppState?.().viewBackgroundColor },
            files: {}, metadata: {}, extensions: {}, format: "excalidraw",
            systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE },
            file: null,
            cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
            cloudDetached: true,
            cloudSaveState: { state: "inactive", error: "" },
            cloudDocumentName: "Cloud diagram",
          },
        };
        const nextTabs = [...canvasTabsRef.current, nextCloudTab].map((tab) => ({ ...tab, active: tab.id === nextCloudTab.id }));
        canvasTabsRef.current = nextTabs;
        setCanvasTabs(nextTabs);
        activeCanvasIdRef.current = nextCloudTab.id;
        cloudRestoringTabIdRef.current = nextCloudTab.id;
        cloudHydrationPendingTabIdRef.current = nextCloudTab.id;
        setActiveCanvasId(nextCloudTab.id);
        setActiveWorkspaceTabId(nextCloudTab.id);

        // A cloud URL always gets its own clean canvas. The previously active
        // tab has already been restored above, so do not let its live scene
        // temporarily become the cloud tab's contents while the network load
        // is in flight.
        cloudSceneReadyRef.current = false;
        cloudDetachedRef.current = true;
        cloudSessionRef.current = { active: false, diagramId: "", projectId: "", revision: null, name: "" };
        setCloudDetached(true);
        setCloudSaveState({ state: "loading", error: "" });
        documentMetadataRef.current = { metadata: {}, extensions: {}, format: "excalidraw" };
        setSavedSketch(null);
        setCurrentFileRef.current?.(null);
        api?.updateScene?.({
          elements: [],
          appState: {
            ...api.getAppState?.(),
            selectedElementIds: {},
            selectedGroupIds: {},
            selectedLinearElement: null,
          },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        api?.history?.clear?.();
        saveCanvasTabs(nextTabs).catch(() => {});
        }
      }
    } else {
      const initial = { id: "canvas-1", name: "Canvas 1", ...createTabDates(), dirty: false, snapshot: captureCanvasTabSnapshot() };
      const nextTabs = cloudDiagramId ? [initial, {
        id: `cloud-${cloudDiagramId}-${Date.now()}`, name: "Cloud diagram", ...createTabDates(), dirty: false,
        snapshot: { elements: [], appState: {}, files: {}, metadata: {}, extensions: {}, format: "excalidraw", systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE }, file: null,
          cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" }, cloudDetached: true,
          cloudSaveState: { state: "inactive", error: "" }, cloudDocumentName: "Cloud diagram" },
      }] : [initial];
      canvasTabsRef.current = nextTabs;
      setCanvasTabs(nextTabs);
      if (cloudDiagramId) {
        activeCanvasIdRef.current = nextTabs[1].id;
        cloudRestoringTabIdRef.current = nextTabs[1].id;
        setActiveCanvasId(nextTabs[1].id);
        setActiveWorkspaceTabId(nextTabs[1].id);
        cloudSceneReadyRef.current = false;
        cloudDetachedRef.current = true;
        cloudSessionRef.current = { active: false, diagramId: "", projectId: "", revision: null, name: "" };
        setCloudDetached(true);
        setCloudSaveState({ state: "loading", error: "" });
        documentMetadataRef.current = { metadata: {}, extensions: {}, format: "excalidraw" };
        setSavedSketch(null);
        setCurrentFileRef.current?.(null);
        apiRef.current?.updateScene?.({
          elements: [],
          appState: {
            ...apiRef.current?.getAppState?.(),
            selectedElementIds: {},
            selectedGroupIds: {},
            selectedLinearElement: null,
          },
          captureUpdate: CaptureUpdateAction.NEVER,
        });
        apiRef.current?.history?.clear?.();
      }
    }
    canvasTabsRestoredRef.current = true;
    setCanvasTabsReady(true);
    if (!failed) refreshCloudTabs(cloudDiagramId);
  }, [sketchReady, apiReady, startupTabs, cloudDiagramId, applyCanvasTabSnapshot, captureCanvasTabSnapshot, refreshCloudTabs, setSavedSketch]);

  const captureOpenCanvasTabs = useCallback(() => {
    const activeId = activeCanvasIdRef.current;
    if (!apiRef.current || cloudRestoringTabIdRef.current === activeId) {
      return canvasTabsRef.current;
    }
    const snapshot = captureCanvasTabSnapshot();
    return canvasTabsRef.current.map((tab) => tab.id === activeId
      ? { ...tab, snapshot }
      : tab);
  }, [captureCanvasTabSnapshot]);

  // Opens the Dashboard overlay. There is no page navigation, so every open canvas tab
  // (and any unsaved scene) stays mounted and untouched underneath it.
  const openDashboard = useCallback(() => {
    requestOpenDashboard();
  }, []);

  // Opens a saved file in a tab of this page. Nothing on screen changes until the file is here; when it cannot be read this
  // throws, and the list the person clicked in says so. Returns false when another file was opened meanwhile.
  const latestOpenRef = useRef(0);
  const openCloudFile = useCallback(async (projectId, diagramId) => {
    // Before the tabs are back there is nothing to add one to: load the page for the file.
    if (!canvasTabsRestoredRef.current) {
      window.location.assign(buildChapterEditorUrl(projectId, diagramId));
      return true;
    }
    const ticket = latestOpenRef.current += 1;
    const show = (tabId) => {
      startupChoiceMadeRef.current = true;
      setStartupChooserOpen(false);
      selectWorkspaceTab(tabId);
    };
    const providerKey = resolveRemoteTarget().key;
    const findOpen = () => canvasTabsRef.current.find((tab) => tab.snapshot?.cloudSession?.active
      && tab.snapshot.cloudSession.diagramId === diagramId && tabBelongsToProvider(tab, providerKey));
    const open = findOpen();
    if (open) {
      show(open.id);
      refreshCloudTabs("", diagramId);
      return true;
    }
    const result = await workspaceClient.getDiagram(diagramId);
    if (ticket !== latestOpenRef.current) return false;
    const already = findOpen();
    if (already) { show(already.id); return true; }
    const { diagram, session, tab } = readCloudFile(result, { diagramId, projectId });
    chapterActivityStore.mergeServer(session.diagramId, diagram);
    const id = `cloud-${diagramId}-${Date.now()}`;
    persistCanvasTabs([...captureOpenCanvasTabs(), {
      id, ...createTabDates(), ...tab,
      snapshot: { systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE }, ...tab.snapshot },
    }]);
    show(id);
    return true;
  }, [captureOpenCanvasTabs, persistCanvasTabs, refreshCloudTabs, selectWorkspaceTab]);

  /** An earlier state of a cloud file, in a tab of its own that is not connected to the file. */
  const openCloudVersion = useCallback(async ({ diagramId, revision, savedAt, name }) => {
    const answer = await workspaceClient.getVersion(diagramId, revision);
    const id = createCanvasTabId(canvasTabsRef.current.map((tab) => tab.id));
    const tab = versionTab(answer, { diagramId, savedAt, name });
    persistCanvasTabs([...captureOpenCanvasTabs(), {
      id, ...createTabDates(), ...tab, snapshot: { systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE }, ...tab.snapshot },
    }]);
    selectWorkspaceTab(id);
    showToast(`Opened “${tab.name}”`);
  }, [captureOpenCanvasTabs, persistCanvasTabs, selectWorkspaceTab, showToast]);

  const openWorkspaceDiagram = useCallback(async (project, diagram) => {
    if (!project?.id || !diagram?.id) return false;
    recordWorkspaceItemOpened(diagram.id, new Date().toISOString());
    return openCloudFile(project.id, diagram.id); // reading the file is also what "Recent" on other computers goes by
  }, [openCloudFile]);

  // The Dashboard moved a file to another project: tabs that hold it follow, so later saves and lists use the new project.
  useEffect(() => {
    const onMoved = ({ detail }) => {
      const { diagramId, projectId } = detail || {};
      if (!diagramId || !projectId) return;
      if (cloudSessionRef.current.diagramId === diagramId) cloudSessionRef.current.projectId = projectId;
      const holds = (tab) => tab.snapshot?.cloudSession?.diagramId === diagramId;
      if (!canvasTabsRef.current.some(holds)) return;
      persistCanvasTabs(canvasTabsRef.current.map((tab) => (holds(tab)
        ? { ...tab, snapshot: { ...tab.snapshot, cloudSession: { ...tab.snapshot.cloudSession, projectId } } } : tab)));
    };
    window.addEventListener("sketchizi:cloud-file-moved", onMoved);
    return () => window.removeEventListener("sketchizi:cloud-file-moved", onMoved);
  }, [canvasTabsRef, cloudSessionRef, persistCanvasTabs]);

  // Appends a blank chapter (a canvas, or another of the New file kinds) to the END of the project's sequence, then opens it.
  // Throws a readable Error so the popover can show it inline.
  const createWorkspaceChapter = useCallback(async (project, name, kind = "canvas") => {
    const chapterName = String(name || "").trim();
    if (!project?.id || !chapterName) return;
    const currentDiagrams = readDiagramRows(await workspaceClient.listDiagrams(project.id));
    const making = `new:${project.id}:${chapterName}`;
    const again = mayBeMade(making); // then a file with this name, or the one that reached the limit, can be our own; the server knows
    if (!again && findDuplicateDiagramName(currentDiagrams, chapterName)) {
      throw new Error("A diagram with this name already exists in this project.");
    }
    const limits = await workspaceClient.getLimits();
    if (!again && isAtDiagramLimit(limits)) {
      throw new Error("Your Saved Files diagram limit has been reached. Delete a diagram before creating another.");
    }
    const { newFileDocument } = await import("../features/workspace/newFileDocument.js");
    const createdResult = await createOnce(making, (clientId) => workspaceClient.createDiagram({
      clientId, projectId: project.id, name: chapterName, format: "excalidraw",
      document: newFileDocument(kind, chapterName),
    }));
    const created = createdResult?.diagram || createdResult;
    if (!created?.id) throw new Error("Saved Files did not return the new file.");
    const chapters = resolveChapterSequence(currentDiagrams.filter((row) => row.id !== created.id), readChapterLayout(project.id));
    const next = appendChapter(chapters, { ...created, name: created.name || chapterName, chapterStatus: "up-next" });
    writeChapterLayout(project.id, buildChapterLayout(next));
    recordWorkspaceItemOpened(created.id);
    workspaceClient.updateDiagramChapter(created.id, next[next.length - 1]).catch(() => {});
    await openCloudFile(project.id, created.id);
  }, [openCloudFile]);

  useEffect(() => {
    const flushCanvasTabs = () => {
      if (!canvasTabsRestoredRef.current) return;
      flushOpenEditors();
      const latest = captureOpenCanvasTabs();
      canvasTabsRef.current = latest;
      saveCanvasTabsPagehideBackup(latest); // only what is not stored yet, a save on its way included
      saveCanvasTabs(latest).catch(() => {});
    };
    window.addEventListener("pagehide", flushCanvasTabs);
    return () => {
      window.removeEventListener("pagehide", flushCanvasTabs);
      if (canvasTabsSaveTimerRef.current) window.clearTimeout(canvasTabsSaveTimerRef.current);
    };
  }, [captureOpenCanvasTabs]);

  const { saveInBrowser, settleBrowserFile, openBrowserFile, renameBrowserFile, deleteBrowserFile } = useBrowserFiles({
    activeCanvasIdRef, canvasTabsRef, canvasTabsReady, captureOpenCanvasTabs, persistCanvasTabs, setStartupChooserOpen, showToast, startupChoiceMadeRef, switchCanvasTab, selectWorkspaceTab,
  });
  settleBrowserFileRef.current = settleBrowserFile;
  // "Save in browser" from the close prompt.
  const saveInBrowserAndCloseTab = useCallback(async ({ tabId }) => {
    setCloseTabPrompt(null);
    if (await saveInBrowser(tabId)) closeSavedTab(tabId);
  }, [closeSavedTab, saveInBrowser]);

  useSharedTabs({
    activeCanvasIdRef, apiRef, applyCanvasTabSnapshot, canvasTabsRef, canvasTabsRestoredRef, captureOpenCanvasTabs, adoptClosedTabs,
    roomTabIdRef, setCanvasTabs, setStorageError, showTabContent, showToast, startupFailed: Boolean(startupTabs?.failed),
  });

  useEffect(() => {
    if (!canvasTabsRestoredRef.current) return;
    const dirty = cloudSessionRef.current.active
      ? isCloudBehind(cloudSaveState.state)
      : Boolean(documentDirty) || ["pending", "saving", "error"].includes(saveStatus.state);
    const current = canvasTabsRef.current;
    let changed = false;
    const next = current.map((tab) => {
      if (tab.id !== activeCanvasIdRef.current || tab.dirty === dirty) return tab;
      changed = true;
      return { ...tab, dirty };
    });
    if (changed) persistCanvasTabs(next);
  }, [documentDirty, cloudSaveState.state, saveStatus.state, persistCanvasTabs]);

  useEffect(() => {
    if (!canvasTabsRestoredRef.current || !apiReady || !currentFile) return;
    persistActiveCanvasSnapshot();
  }, [apiReady, currentFile, persistActiveCanvasSnapshot]);

  useEffect(() => {
    if (!apiReady || !currentFile) return;
    markCurrentDocumentChanged(apiRef.current?.getSceneElementsIncludingDeleted?.() || apiRef.current?.getSceneElements?.() || []);
  }, [apiReady, currentFile, markCurrentDocumentChanged]);

  return {
    persistCanvasTabs,
    updateActiveCanvasStartDate,
    updateCanvasActivity,
    openTodoTab,
    closeTodoTab,
    updateCanvasTodoItems,
    updateThinkingBoard,
    updateMarkdownDoc,
    updateNetworkLab,
    updateNotionLive,
    persistActiveCanvasSnapshot,
    switchCanvasTab,
    selectWorkspaceTab,
    makeActiveTabCanvas,
    createCanvasTab,
    reopenClosedTab,
    openSceneAsNewCanvas,
    openCloudVersion,
    deleteClosedTab,
    clearClosedTabs,
    performCloseCanvasTab,
    closeCanvasTab,
    saveAndCloseTab,
    saveInBrowser,
    saveInBrowserAndCloseTab,
    openBrowserFile,
    renameBrowserFile,
    deleteBrowserFile,
    reorderCanvasTabs,
    togglePinCanvasTab,
    openDashboard,
    openWorkspaceDiagram,
    createWorkspaceChapter,
  };
}

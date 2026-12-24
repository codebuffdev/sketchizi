import { useCallback, useEffect, useRef, useState } from "react";
import { readCloudLink } from "../features/workspace/cloudLink.js";
import { getCollaborationRoomId } from "../collaboration.js";
import { readSkipLocalDraftPrompt } from "../features/navigation/useSketchiziPreferences";
import { createFirstTab, normalizeStoredTabs, pickStartupTab } from "../features/workspace/startupTabs.js";
import { loadCanvasTabs, saveCanvasTabs } from "../persistence.js";

/**
 * Tab & workspace lifecycle, phase 1: the state and refs that describe the open canvas tabs,
 * the recently-closed ("local drafts") list and the close-tab prompt.
 *
 * This is split from useWorkspaceTabs (phase 2, the operations) on purpose: persistence
 * needs commitCanvasTabs/canvasTabsRef/setCanvasTabs early, while the operations need
 * values produced by persistence and the file manager. Declaring state first keeps every
 * dependency flowing forward with no late-bound closures.
 *
 * Moved verbatim out of App.jsx; declaration order is unchanged.
 */
export function useWorkspaceTabState() {
  const [canvasTabs, setCanvasTabs] = useState(() => [createFirstTab()]);
  const [closeTabPrompt, setCloseTabPrompt] = useState(null);
  const [dontAskDraftChecked, setDontAskDraftChecked] = useState(false);

  // Recently closed tabs ("local drafts"): persisted in IndexedDB so a closed
  // canvas can always be reopened, including after a page reload.
  const [closedTabs, setClosedTabs] = useState([]);
  const closedTabsRef = useRef([]);
  const [closedTabToast, setClosedTabToast] = useState(null);
  const closedTabToastTimerRef = useRef(null);
  const skipDraftPromptRef = useRef(readSkipLocalDraftPrompt());
  const [activeCanvasId, setActiveCanvasId] = useState("canvas-1");
  const [activeWorkspaceTabId, setActiveWorkspaceTabId] = useState("canvas-1");
  const [canvasTabsReady, setCanvasTabsReady] = useState(false);
  const canvasTabsRef = useRef(canvasTabs);
  const activeCanvasIdRef = useRef("canvas-1");
  const canvasTabsRestoredRef = useRef(false);
  const canvasTabsSaveTimerRef = useRef(null);
  const commitCanvasTabs = useCallback(() => {
    if (!canvasTabsRestoredRef.current) return Promise.resolve();
    return saveCanvasTabs(canvasTabsRef.current);
  }, []);
  activeCanvasIdRef.current = activeCanvasId;

  // The saved tabs are read as soon as the page loads, so the first thing drawn is the tab the person left open.
  // `startupTabs` stays null until then; useWorkspaceTabs finishes the restore once the editor is up.
  const [startupTabs, setStartupTabs] = useState(null);
  useEffect(() => {
    let cancelled = false;
    loadCanvasTabs().then((stored) => {
      if (cancelled) return;
      const cloudDiagramId = readCloudLink().diagramId;
      const tabs = Array.isArray(stored) ? normalizeStoredTabs(stored) : null;
      // An empty list means every tab was closed: the welcome page. A shared or cloud link still needs a canvas.
      const empty = Boolean(tabs) && !tabs.length && !cloudDiagramId && !getCollaborationRoomId();
      if (tabs?.length || empty) {
        const active = pickStartupTab(tabs, cloudDiagramId);
        canvasTabsRef.current = tabs;
        setCanvasTabs(tabs);
        activeCanvasIdRef.current = active?.id || "";
        setActiveCanvasId(active?.id || "");
        setActiveWorkspaceTabId(active?.todoTabOpen && active.todoTabActive ? `todo:${active.id}` : active?.id || "");
      }
      setStartupTabs({ stored, empty, failed: false });
    }).catch(() => { if (!cancelled) setStartupTabs({ stored: null, empty: false, failed: true }); });
    return () => { cancelled = true; };
  }, []);

  return {
    canvasTabs,
    setCanvasTabs,
    closeTabPrompt,
    setCloseTabPrompt,
    dontAskDraftChecked,
    setDontAskDraftChecked,
    closedTabs,
    setClosedTabs,
    closedTabsRef,
    closedTabToast,
    setClosedTabToast,
    closedTabToastTimerRef,
    skipDraftPromptRef,
    activeCanvasId,
    setActiveCanvasId,
    activeWorkspaceTabId,
    setActiveWorkspaceTabId,
    startupTabs,
    canvasTabsReady,
    setCanvasTabsReady,
    canvasTabsRef,
    activeCanvasIdRef,
    canvasTabsRestoredRef,
    canvasTabsSaveTimerRef,
    commitCanvasTabs,
  };
}

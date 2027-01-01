import { useEffect, useMemo, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { showOpenedDrawing } from "../canvas/showElements.js";
import { isContentTab } from "../workspace/tabContent.js";
import { getWorkspaceTabMode } from "../workspace/WorkspaceModeIcon.jsx";
import { contentOfTab, patchOfTab } from "./pageParts.js";

const SAVE_BACKGROUND_TAB_MS = 1000;

const isUntouched = (tab, elements) => !isContentTab(tab) && !tab.snapshot?.cloudSession?.active && !tab.snapshot?.file
  && !(elements || []).some((element) => !element.isDeleted);

/**
 * Ties a shared room to one tab. A guest's room opens in a tab of its own, so the drawing they had open is never
 * replaced; and what anyone does in their other tabs stays private.
 */
export function useRoomTab({ collaboration, apiRef, apiReady, activeCanvasId, activeCanvasIdRef, canvasTabsRef, canvasTabsReady, createCanvasTab, switchCanvasTab, persistCanvasTabs }) {
  const { roomTabsRef, noteTabShown, resumeCollaboration, offerJoin, collaborationRemoteUpdateRef } = collaboration;
  const saveTimerRef = useRef(null);

  roomTabsRef.current = useMemo(() => {
    const find = (id) => canvasTabsRef.current.find((tab) => tab.id === id) || null;
    const patch = (id, change) => canvasTabsRef.current.map((tab) => (tab.id === id ? { ...tab, ...change(tab) } : tab));
    // Straight into the list, without a render for every change someone else makes; the save follows in one go.
    const writeTab = (id, change) => {
      canvasTabsRef.current = patch(id, change);
      if (saveTimerRef.current) return;
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        persistCanvasTabs(canvasTabsRef.current);
      }, SAVE_BACKGROUND_TAB_MS);
    };
    const write = (id, { elements, files }) => writeTab(id, (tab) => ({ dirty: true, snapshot: { ...tab.snapshot, elements, files } }));
    return {
      activeId: () => activeCanvasIdRef.current,
      activeName: () => find(activeCanvasIdRef.current)?.name || "",
      has: (id) => Boolean(find(id)),
      read: (id) => { const tab = find(id); return tab ? { elements: tab.snapshot?.elements || [], files: tab.snapshot?.files || {} } : null; },
      write,
      /** The tab to share: the open one. */
      ensureTab: (name) => {
        const active = find(activeCanvasIdRef.current);
        return active ? active.id : createCanvasTab({ name, gridSetup: false });
      },
      isSystemDesign: (id) => getWorkspaceTabMode(find(id)) === "system-design",
      /** "markdown", "thinking" or "network"; "" when the tab is a drawing. */
      pageKind: (id) => { const tab = find(id); return tab && isContentTab(tab) ? getWorkspaceTabMode(tab) : ""; },
      readPage: (id, kind) => contentOfTab(find(id), kind),
      writePage: (id, kind, content) => writeTab(id, () => ({ dirty: true, ...patchOfTab(kind, content) })),
      openPage: ({ name, page }) => {
        const id = createCanvasTab({ name, type: page.kind, gridSetup: false, activate: false, markdownText: "" });
        const content = page.all(contentOfTab(find(id), page.kind));
        writeTab(id, () => patchOfTab(page.kind, page.view ? { ...content, viewport: page.view } : content));
        persistCanvasTabs(canvasTabsRef.current);
        switchCanvasTab(id);
        return id;
      },
      /** A tab for a room this person just joined. */
      open: ({ name, type, elements, files }) => {
        const api = apiRef.current;
        const active = find(activeCanvasIdRef.current);
        if (api && active && type !== "system-design" && isUntouched(active, api.getSceneElements())) {
          persistCanvasTabs(patch(active.id, () => ({ name, gridSetupPending: false })));
          if (Object.keys(files).length) api.addFiles?.(Object.values(files));
          collaborationRemoteUpdateRef.current = true;
          try { api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER }); } finally { collaborationRemoteUpdateRef.current = false; }
          showOpenedDrawing(api, elements);
          return active.id;
        }
        const id = createCanvasTab({ name, ...(type === "system-design" ? { type } : {}), gridSetup: false, activate: false });
        write(id, { elements, files });
        switchCanvasTab(id);
        return id;
      },
    };
  }, [activeCanvasIdRef, apiRef, canvasTabsRef, collaborationRemoteUpdateRef, createCanvasTab, persistCanvasTabs, switchCanvasTab]);

  useEffect(() => {
    noteTabShown("");
    const api = apiRef.current;
    if (!apiReady || !api || !activeCanvasId) return undefined;
    let current = true;
    const shown = () => { if (current && activeCanvasIdRef.current === activeCanvasId) noteTabShown(activeCanvasId); };
    // An editor that is still starting puts its first content on the canvas last, over anything set before.
    if (api.onEvent) api.onEvent("editor:initialize", shown); else shown();
    return () => { current = false; };
  }, [activeCanvasId, activeCanvasIdRef, apiReady, apiRef, noteTabShown]);

  // Once, when the tabs are back: into the room this page was in before a refresh, or to the question for a name.
  const startedRef = useRef(false);
  useEffect(() => {
    if (!canvasTabsReady || !apiReady || startedRef.current) return;
    startedRef.current = true;
    resumeCollaboration().then((resumed) => { if (!resumed) offerJoin(); });
  }, [apiReady, canvasTabsReady, offerJoin, resumeCollaboration]);

  useEffect(() => () => { if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current); }, []);
}

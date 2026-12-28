import { useEffect, useRef } from "react";
import { forgetPagehideBackup, loadClosedTabs, onCanvasTabsSaved, readNewerTabs, saveCanvasTabs } from "../persistence.js";
import { isContentTab } from "../features/workspace/tabContent.js";
import { withTabModeExtension } from "../features/workspace/cloudTabMode.js";
import { sanitizeTabAppState } from "../features/workspace/tabSnapshot.js";
import { flushOpenEditors } from "./useFlushOnLeave.js";
import { logger } from "../logging/logger";

const RETRY_MS = 10_000;

/**
 * The stored tabs are shared by every open window (persistence.js merges them). This keeps one window in step: it shows
 * what another window wrote to a tab, says when a save fails and tries again, and saves as soon as the page is hidden.
 */
export function useSharedTabs({
  activeCanvasIdRef, apiRef, applyCanvasTabSnapshot, canvasTabsRef, canvasTabsRestoredRef, captureOpenCanvasTabs, adoptClosedTabs,
  roomTabIdRef, setCanvasTabs, setStorageError, showTabContent, showToast, startupFailed,
}) {
  const now = useRef(null);
  now.current = { applyCanvasTabSnapshot, captureOpenCanvasTabs, adoptClosedTabs, showTabContent, showToast };

  useEffect(() => {
    if (startupFailed) setStorageError?.({ kind: "tabs-read", message: "Your saved tabs could not be read." });
  }, [startupFailed, setStorageError]);

  useEffect(() => {
    let retry = null;
    let told = false;
    const stopListening = onCanvasTabsSaved(({ ok, error, replaced = [] }) => {
      if (ok === undefined) return;
      if (retry) window.clearTimeout(retry);
      retry = null;
      if (!ok) {
        // Said once: hiding it lasts until a save has worked again.
        if (!told) setStorageError?.((current) => { if (current) return current; told = true; return { kind: error?.kind || "write", message: error?.message, from: "tabs" }; });
        retry = window.setTimeout(() => { retry = null; saveCanvasTabs(canvasTabsRef.current).catch(() => {}); }, RETRY_MS);
        return;
      }
      told = false;
      setStorageError?.((current) => (current?.from === "tabs" ? null : current));
      if (!replaced.length) return;
      loadClosedTabs().then((stored) => now.current.adoptClosedTabs(stored)).catch(() => {});
      now.current.showToast(`“${replaced[0].name}” was also changed in another window. That version is in Recently closed`);
    });
    return () => { stopListening(); if (retry) window.clearTimeout(retry); };
  }, [canvasTabsRef, setStorageError]);

  useEffect(() => {
    let timer = null;
    let reading = false;
    const show = ({ tab: theirs, accept }) => {
      const current = canvasTabsRef.current.find((tab) => tab.id === theirs.id);
      if (!current) return;
      accept();
      const live = activeCanvasIdRef.current === theirs.id;
      const own = isContentTab(theirs) && isContentTab(current);
      const view = live && apiRef.current ? sanitizeTabAppState(apiRef.current.getAppState?.()) : current.snapshot?.appState || {};
      // The open editor of a page or a board holds its own copy: showTabContent tells it.
      const next = {
        ...theirs, active: current.active, todoTabOpen: current.todoTabOpen, todoTabActive: current.todoTabActive,
        ...(own ? { markdownDoc: current.markdownDoc, thinkingBoard: current.thinkingBoard, networkLab: current.networkLab, snapshot: current.snapshot } : {
          snapshot: theirs.snapshot && { ...theirs.snapshot, appState: { ...theirs.snapshot.appState, scrollX: view.scrollX, scrollY: view.scrollY, zoom: view.zoom } },
        }),
      };
      canvasTabsRef.current = canvasTabsRef.current.map((tab) => (tab.id === theirs.id ? next : tab));
      setCanvasTabs(canvasTabsRef.current);
      if (own) {
        now.current.showTabContent?.(theirs.id, { elements: theirs.snapshot?.elements, files: theirs.snapshot?.files, extensions: withTabModeExtension({}, theirs) }, { extensions: withTabModeExtension({}, current) });
      } else if (live) now.current.applyCanvasTabSnapshot(next);
    };
    const look = async () => {
      timer = null;
      if (reading || !canvasTabsRestoredRef.current || document.visibilityState === "hidden") return;
      if (apiRef.current?.getAppState?.()?.editingTextElement) return;
      reading = true;
      try {
        flushOpenEditors();
        const newer = await readNewerTabs(now.current.captureOpenCanvasTabs());
        if (!newer.length) return;
        // Something may have been edited here while the stored tabs were read.
        flushOpenEditors();
        const still = new Set((await readNewerTabs(now.current.captureOpenCanvasTabs())).map(({ tab }) => tab.id));
        for (const item of newer) if (still.has(item.tab.id) && !(roomTabIdRef?.current === item.tab.id && roomTabIdRef.live?.())) show(item);
      } catch (error) {
        logger.warn("Changes from another window could not be read", { category: "persistence", error });
      } finally { reading = false; }
    };
    const soon = () => { if (!timer) timer = window.setTimeout(look, 150); };
    // The window someone works in is not changed under their hands: it looks when they come to it.
    const stopListening = onCanvasTabsSaved(({ changedElsewhere }) => { if (changedElsewhere && !document.hasFocus()) soon(); });
    const onVisibility = () => {
      if (document.visibilityState !== "hidden") { soon(); return; }
      // A phone can end a hidden page without another word.
      if (!canvasTabsRestoredRef.current) return;
      flushOpenEditors();
      saveCanvasTabs(now.current.captureOpenCanvasTabs()).catch(() => {});
    };
    const onPageShow = (event) => { if (event.persisted) { forgetPagehideBackup(); soon(); } };
    window.addEventListener("focus", soon);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopListening();
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("focus", soon);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeCanvasIdRef, apiRef, canvasTabsRef, canvasTabsRestoredRef, roomTabIdRef, setCanvasTabs]);
}

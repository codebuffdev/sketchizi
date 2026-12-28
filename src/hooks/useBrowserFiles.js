import { useCallback, useEffect, useRef } from "react";
import { onCanvasTabsSaved } from "../persistence.js";
import { createBrowserFile, deleteBrowserFile, listBrowserFiles, readBrowserFile, renameBrowserFile, updateBrowserFile } from "../features/files/browserFilesStore.js";
import { askReplaceFile, matchBrowserFile, sourceOfTab } from "../features/files/browserFileMatch.js";
import { buildTabRecord, describeClosedContent, isTabBackedByFileOrCloud, restoreClosedTab } from "../features/workspace/closedTabs.js";
import { prepareTabsForPersistence } from "../features/workspace/tabSnapshot.js";
import { withTabName } from "../features/workspace/tabLabel.js";
import { sameSign, signTab } from "../features/workspace/tabMerge.js";
import { isContentTab } from "../features/workspace/tabContent.js";
import { flushOpenEditors } from "./useFlushOnLeave.js";
import { logger } from "../logging/logger";

const NOTE_KEY = "sketchizi-browser-files-note";
const reason = (error) => (error?.name === "QuotaExceededError" ? "This browser has no room left" : "This browser refused to store it");

/** What is stored of a tab: a record like that of a closed tab, and the line the list shows. */
export function describeTabFile(tab) {
  const record = structuredClone(prepareTabsForPersistence([buildTabRecord(tab, tab.snapshot || {})])[0]);
  const type = !isContentTab(tab) && record.snapshot.systemDesign?.active ? "system-design" : tab.type || tab.mode || "canvas";
  return { record, info: { name: record.name, type, about: describeClosedContent(record) } };
}

const sign = (record) => signTab({ ...record.tab, name: record.name, snapshot: record.snapshot });

/** One write at a time per file, so an older version can never land on a newer one. */
const queues = new Map();
function store(id, tab, file = describeTabFile(tab)) {
  const { info, record } = file;
  const next = (queues.get(id) || Promise.resolve()).catch(() => {}).then(() => updateBrowserFile(id, info, record, file.now));
  queues.set(id, next);
  return next;
}

/**
 * "Save in browser": the tab becomes a file of its own in this browser that stays until it is deleted. While the tab is
 * open the file follows every autosave (`tab.browserFileId` ties the two together).
 */
export function useBrowserFiles({
  activeCanvasIdRef, canvasTabsRef, canvasTabsReady, captureOpenCanvasTabs, persistCanvasTabs, setStartupChooserOpen, showToast, startupChoiceMadeRef, switchCanvasTab, selectWorkspaceTab,
}) {
  const change = useCallback((match, update) => {
    if (canvasTabsRef.current.some(match)) persistCanvasTabs(captureOpenCanvasTabs().map((tab) => (match(tab) ? update(tab) : tab)));
  }, [canvasTabsRef, captureOpenCanvasTabs, persistCanvasTabs]);
  const unlink = useCallback((fileId) => change((tab) => tab.browserFileId === fileId, ({ browserFileId: _gone, ...tab }) => tab), [change]);

  const follow = useCallback(async (tab) => {
    try {
      if (!await store(tab.browserFileId, tab)) unlink(tab.browserFileId); // deleted in another window
    } catch (error) {
      logger.warn("A file in this browser could not be updated", { category: "persistence", error });
      showToast(`“${tab.name}” could not be saved in this browser: ${reason(error).toLowerCase()}`, "error");
    }
  }, [showToast, unlink]);

  useEffect(() => onCanvasTabsSaved(({ ok, changed = [] }) => {
    if (ok) for (const tab of changed) if (tab.browserFileId) follow(tab);
  }), [follow]);

  // Words typed just before the last window closed reached the stored tabs, but maybe not the file.
  useEffect(() => {
    if (!canvasTabsReady) return;
    for (const tab of canvasTabsRef.current) {
      if (!tab.browserFileId) continue;
      readBrowserFile(tab.browserFileId).then((record) => {
        if (!record || !sameSign(sign(record), sign(describeTabFile(tab).record))) follow(tab);
      }).catch((error) => logger.warn("A file in this browser could not be read", { category: "persistence", error }));
    }
  }, [canvasTabsReady]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Saves a tab (the open one by default). A cloud or disk file keeps its own place, so it gets a separate copy. */
  const saving = useRef(false);
  const saveInBrowser = useCallback(async (tabId = activeCanvasIdRef.current) => {
    if (saving.current) return false; // a double click must not make two files
    saving.current = true;
    flushOpenEditors();
    const tab = captureOpenCanvasTabs().find((item) => item.id === tabId);
    try {
      if (!tab) return false;
      if (tab.browserFileId && await store(tab.browserFileId, tab)) { showToast("Saved in this browser"); return true; }
      const copy = isTabBackedByFileOrCloud(tab.snapshot);
      const now = Date.now();
      const { info, record } = describeTabFile(tab);
      const source = sourceOfTab(tab);
      Object.assign(info, source && { source }, copy && { copiedAt: now });
      // Saving the same document again goes into the file it already has.
      const match = matchBrowserFile(await listBrowserFiles(), { source, name: info.name, type: info.type });
      let answer = match ? "replace" : "both";
      if (match && !match.sure) {
        const old = await readBrowserFile(match.file.id);
        if (old && !sameSign(sign({ ...old, name: record.name, tab: withTabName(old.tab, record.name) }), sign({ ...record, tab: withTabName(record.tab, record.name) }))) answer = await askReplaceFile(info.name);
      }
      if (!answer) return false;
      let id = answer === "replace" ? match.file.id : "";
      if (id) unlink(id); // a tab that shows the old version keeps it, as a draft
      // A copy must not come back under the id of the tab it was made from.
      const place = (fileId) => (copy ? { ...record, originalId: fileId } : record);
      if (!id || !await store(id, tab, { info, record: place(id), now })) {
        id = `file-${crypto.randomUUID()}`;
        await createBrowserFile(id, info, place(id), now);
      }
      if (!copy) change((item) => item.id === tabId, (item) => ({ ...item, browserFileId: id }));
      navigator.storage?.persist?.().catch(() => {}); // asks not to be cleared when the disk runs full; may be refused
      let first = false;
      try { first = !localStorage.getItem(NOTE_KEY); localStorage.setItem(NOTE_KEY, "1"); } catch { /* blocked */ }
      showToast(`${copy ? "A copy is saved" : "Saved"} in this browser${first ? ". Not a backup: clearing browser data deletes it" : ""}`);
      return true;
    } catch (error) {
      logger.warn("A tab could not be saved in this browser", { category: "persistence", error });
      showToast(`Not saved: ${reason(error).toLowerCase()}`, "error");
      return false;
    } finally { saving.current = false; }
  }, [activeCanvasIdRef, captureOpenCanvasTabs, change, showToast, unlink]);

  /** Brings a tab's file up to date before the tab closes. False: it has none, or it could not be written. */
  const settleBrowserFile = useCallback(async (tabId) => {
    const tab = captureOpenCanvasTabs().find((item) => item.id === tabId);
    if (!tab?.browserFileId) return false;
    try {
      if (await store(tab.browserFileId, tab)) return true;
      unlink(tab.browserFileId);
    } catch (error) {
      logger.warn("A file in this browser could not be updated", { category: "persistence", error });
      showToast(`Not saved: ${reason(error).toLowerCase()}`, "error");
    }
    return false;
  }, [captureOpenCanvasTabs, showToast, unlink]);

  const openBrowserFile = useCallback(async (fileId) => {
    const show = (tabId, go) => { startupChoiceMadeRef.current = true; setStartupChooserOpen(false); go(tabId); return true; };
    const isOpen = () => canvasTabsRef.current.find((tab) => tab.browserFileId === fileId);
    if (isOpen()) return show(isOpen().id, selectWorkspaceTab);
    const record = await readBrowserFile(fileId);
    if (isOpen()) return show(isOpen().id, selectWorkspaceTab);
    const tab = restoreClosedTab(record, canvasTabsRef.current.map((item) => item.id));
    if (!tab) return false;
    persistCanvasTabs([...captureOpenCanvasTabs(), { ...tab, browserFileId: fileId }]);
    return show(tab.id, switchCanvasTab);
  }, [canvasTabsRef, captureOpenCanvasTabs, persistCanvasTabs, selectWorkspaceTab, setStartupChooserOpen, startupChoiceMadeRef, switchCanvasTab]);

  const renameFile = useCallback(async (fileId, name) => {
    await renameBrowserFile(fileId, name);
    if (canvasTabsRef.current.some((tab) => tab.browserFileId === fileId)) { change((tab) => tab.browserFileId === fileId, (tab) => withTabName(tab, name)); return; }
    const record = await readBrowserFile(fileId);
    if (!record) return;
    const next = { ...record, name, tab: withTabName(record.tab, name) };
    await updateBrowserFile(fileId, { name }, next);
  }, [canvasTabsRef, change]);

  /** The file goes for good; a tab that shows it stays open as a draft. */
  const deleteFile = useCallback(async (fileId) => {
    await deleteBrowserFile(fileId);
    unlink(fileId);
  }, [unlink]);

  return { saveInBrowser, settleBrowserFile, openBrowserFile, renameBrowserFile: renameFile, deleteBrowserFile: deleteFile };
}

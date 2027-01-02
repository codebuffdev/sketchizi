import { useCallback, useEffect, useState } from "react";
import NotionPublishDialog, { takePendingPublish } from "./NotionPublishDialog.jsx";
import { takeNotionOAuthResult } from "./NotionIntegrationSettings.jsx";
import { buildTabNotionContent } from "./notionTabContent.js";
import { NOTION_PUBLISH_EVENT } from "./NotionTabButton.jsx";
import { getWorkspaceTabMode } from "../workspace/WorkspaceModeIcon.jsx";

/**
 * Hosts the top-bar "Save to Notion" for every tab except Markdown (MarkdownTab answers the same event with its own dialog) and Todo.
 * `getTab` returns the active tab with its live scene, so what is published is what is on screen.
 */
export default function NotionTabPublish({ tabId, getTab, getCanvasApi = null, isDarkTheme, storageMode }) {
  const [dialog, setDialog] = useState(null);
  const eligible = useCallback(() => {
    const tab = getTab();
    return tab && tab.id === tabId && getWorkspaceTabMode(tab) !== "markdown" ? tab : null;
  }, [getTab, tabId]);

  useEffect(() => {
    const open = () => { const tab = eligible(); if (tab) setDialog({ tabId: tab.id, title: tab.name, resume: null }); };
    window.addEventListener(NOTION_PUBLISH_EVENT, open);
    return () => window.removeEventListener(NOTION_PUBLISH_EVENT, open);
  }, [eligible]);

  // Reopen after the Notion authorization round trip; close when the person moves to another tab.
  useEffect(() => {
    setDialog((current) => (current && current.tabId !== tabId ? null : current));
    const tab = eligible();
    const pending = tab ? takePendingPublish(tab.id) : null;
    if (pending) setDialog({ tabId: tab.id, title: tab.name, resume: { jobId: pending.jobId || "", message: takeNotionOAuthResult(null) } });
  }, [tabId]); // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => setDialog(null), []);
  if (!dialog) return null;
  return (
    <NotionPublishDialog
      tabId={dialog.tabId}
      title={dialog.title}
      getContent={() => { const tab = getTab(); return buildTabNotionContent(tab, getWorkspaceTabMode(tab)); }}
      getCanvasApi={getCanvasApi}
      isDarkTheme={isDarkTheme}
      storageMode={storageMode}
      resume={dialog.resume}
      onClose={close}
    />
  );
}

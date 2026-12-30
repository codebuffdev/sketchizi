import { useEffect, useMemo, useRef, useState } from "react";
import { listBrowserFiles } from "../features/files/browserFilesStore.js";
import { describeClosedAt } from "../features/workspace/closedTabs.js";
import { choiceForTabMode } from "../features/workspace/welcomeChoices.js";
import { getWorkspaceTabMode } from "../features/workspace/WorkspaceModeIcon.jsx";
import { formatRelativeTime } from "../features/workspace/workspaceExport.js";

const NONE = [];

/** The files the search offers: the other open tabs (`openTabs`), then, newest first, those saved in this browser and the closed tabs. Read each time it opens. */
export function useSearchFiles({ open, closedTabs, reopenClosedTab, openBrowserFile, onFailed, openTabs = NONE, selectTab }) {
  const [saved, setSaved] = useState([]);
  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    listBrowserFiles().then((files) => { if (current) setSaved(files); }, () => { if (current) setSaved([]); });
    return () => { current = false; };
  }, [open]);
  const actRef = useRef(null);
  actRef.current = { reopenClosedTab, openBrowserFile, onFailed, selectTab };

  return useMemo(() => {
    if (!open) return [];
    const row = (tab, rest) => {
      const tabMode = tab.isTodoTab ? "todo" : getWorkspaceTabMode(tab);
      const { mode, icon } = choiceForTabMode(tabMode);
      return { mode, tabMode, path: icon, keywords: ["file", "recent"], ...rest };
    };
    const here = openTabs.map((tab) => row(tab, { id: `open-${tab.id}`, name: tab.name, kind: "Open now", isOpen: true, open: () => actRef.current.selectTab(tab.id) }));
    return [...here, ...[
      ...saved.map((file) => row(file, {
        id: `saved-${file.id}`, name: file.name, at: file.updatedAt, kind: `Saved ${formatRelativeTime(file.updatedAt)}`,
        open: async () => { if (!await Promise.resolve(actRef.current.openBrowserFile(file.id)).catch(() => false)) actRef.current.onFailed?.(); },
      })),
      ...closedTabs.map((record) => row({ ...record.tab, snapshot: record.snapshot }, {
        id: `closed-${record.closedId}`, closedId: record.closedId, name: record.name, at: record.closedAt, kind: describeClosedAt(record), open: () => actRef.current.reopenClosedTab(record.closedId),
      })),
    ].sort((a, b) => (b.at || 0) - (a.at || 0))];
  }, [closedTabs, open, openTabs, saved]);
}

import { useEffect, useState } from "react";
import { fetchCurrentUser } from "../../../features/auth/authClient.js";
import { lastUsedAt, recentFiles } from "../../../features/workspace/dashboardModel.js";
import { readDiagramRows } from "../../../features/workspace/diagramNames.js";
import { fileKind } from "../../../features/workspace/filePreview.js";
import { isWorkspaceUnauthorized, readWorkspaceCache, workspaceClient, writeWorkspaceCache } from "../../../features/workspace/workspaceClient.js";
import { currentName } from "../../../features/workspace/tabLabel.js";
import { useStorageTarget } from "../../../services/storage/useStorageTarget.js";

/** "checking", "in", "out", or "own" when files go to the person's own database. */
export function useAccountState() {
  const { mode, epoch } = useStorageTarget();
  const [state, setState] = useState("checking");
  useEffect(() => {
    if (mode === "custom_postgres") { setState("own"); return undefined; }
    const controller = new AbortController();
    const ask = () => fetchCurrentUser(controller.signal)
      .then(({ authenticated }) => setState(authenticated ? "in" : "out"), (error) => { if (error?.name !== "AbortError") setState((now) => (now === "in" ? now : "out")); });
    ask();
    window.addEventListener("sketchizi:auth-changed", ask);
    return () => { controller.abort(); window.removeEventListener("sketchizi:auth-changed", ask); };
  }, [mode, epoch]);
  return state;
}

const rowsOf = (projects, files) => recentFiles(projects, files, Infinity).map(({ project, chapter }) => ({
  id: chapter.id, name: currentName(String(chapter.name || chapter.title || "Untitled")), tabMode: fileKind(chapter.document) || chapter.kind || "", at: lastUsedAt(chapter), project, chapter,
}));

/** Every file of the account, newest first: what this phone remembers at once, then what the server says. */
export function useCloudFiles(enabled) {
  const { providerKey, epoch } = useStorageTarget();
  const [state, setState] = useState({ files: [], status: "idle" });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!enabled) { setState({ files: [], status: "idle" }); return undefined; }
    let current = true;
    const cache = readWorkspaceCache(providerKey);
    const known = rowsOf(cache.projects || [], cache.chapters || {});
    setState({ files: known, status: "loading" });
    (async () => {
      const result = await workspaceClient.listProjects();
      const projects = (Array.isArray(result) ? result : result?.projects || []).filter((row) => row?.id);
      const lists = await Promise.all(projects.map(async (project) => {
        const files = readDiagramRows(await workspaceClient.listDiagrams(project.id)).map((file) => ({ ...file, kind: fileKind(file.document) || file.kind || "" }));
        return [project.id, files];
      }));
      if (!current) return;
      const chapters = Object.fromEntries(lists);
      writeWorkspaceCache({ projects, chapters }, providerKey);
      setState({ files: rowsOf(projects, chapters), status: "ready" });
    })().catch((error) => { if (current) setState((now) => ({ ...now, status: isWorkspaceUnauthorized(error) ? "out" : "failed" })); });
    return () => { current = false; };
  }, [enabled, providerKey, epoch, again]);
  return { ...state, retry: () => setAgain((count) => count + 1) };
}

// Earlier states of a cloud file. The server keeps a few of them on its own; one opens as a copy, so the file itself is never replaced.
import { useEffect, useState } from "react";
import { readCloudFile } from "./cloudFileTab.js";
import { workspaceClient } from "./workspaceClient.js";

export const versionName = (name, savedAt) => `${name} (${new Date(savedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})`;

/** The tab for the server's answer: what the file held, with nothing that ties it to the file. */
export function versionTab(answer, { diagramId, savedAt, name }) {
  const label = versionName(name, savedAt);
  const { tab } = readCloudFile({ id: diagramId, name: label, revision: answer?.revision, document: answer?.document }, { diagramId, projectId: "" });
  return {
    ...tab, name: label, dirty: true,
    snapshot: {
      ...tab.snapshot, cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
      cloudDetached: true, cloudSaveState: { state: "inactive", error: "" }, cloudDocumentName: "Cloud diagram",
    },
  };
}

/** `{ status: "loading" | "ready" | "failed", versions }`, asked for again whenever `wanted` turns true. */
export function useCloudVersions(diagramId, wanted) {
  const [state, setState] = useState({ status: "loading", versions: [] });
  useEffect(() => {
    if (!wanted || !diagramId) return undefined;
    let current = true;
    setState((now) => ({ ...now, status: "loading" }));
    workspaceClient.listVersions(diagramId).then(
      (rows) => { if (current) setState({ status: "ready", versions: Array.isArray(rows) ? rows : [] }); },
      () => { if (current) setState({ status: "failed", versions: [] }); },
    );
    return () => { current = false; };
  }, [diagramId, wanted]);
  return state;
}

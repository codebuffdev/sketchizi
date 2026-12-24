// A link to one cloud file: /?editor=1&cloudDiagramId=…&cloudProjectId=… It says what to open once. When it stayed in the
// address, every reload opened that file again, whatever tabs had been opened or closed since.

/** What the address asks for: `{ diagramId, projectId }`, both "" without a link. */
export function readCloudLink(href = window.location.href) {
  const params = new URL(href).searchParams;
  return { diagramId: params.get("cloudDiagramId") || "", projectId: params.get("cloudProjectId") || "" };
}

/** The same address without the link, everything else kept. */
export function withoutCloudLink(href) {
  const url = new URL(href);
  url.searchParams.delete("cloudDiagramId");
  url.searchParams.delete("cloudProjectId");
  return url.pathname + url.search + url.hash;
}

/** Takes the link out of the address: from now on the saved tabs say what a reload shows. */
export function forgetCloudLink() {
  if (readCloudLink().diagramId) window.history.replaceState(window.history.state, "", withoutCloudLink(window.location.href));
}

/** Whether trying the link again cannot help: the file is gone, or belongs to someone else. */
export const isDeadCloudLink = (error) => [403, 404, 410].includes(error?.status);

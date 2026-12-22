// Naming, deleting and loading of Saved Files projects (used by the Dashboard).

export const PROJECT_NAME_MAX = 120; // same limit as the server

/** Any readable name is allowed (capitals, spaces, any language); only stray whitespace is tidied. */
export const cleanProjectName = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, PROJECT_NAME_MAX).trim();

export function isProjectNameTaken(projects, name, exceptId = "") {
  const wanted = cleanProjectName(name).toLocaleLowerCase();
  return projects.some((project) => project.id !== exceptId && cleanProjectName(project.name).toLocaleLowerCase() === wanted);
}

/** The confirmation text. `count` is null (or not a number) when the project's files could not be counted. */
export function projectDeleteSummary({ count, hasOpenChapter = false }) {
  const files = !Number.isFinite(count) ? "all the files in it"
    : count === 0 ? "" : count === 1 ? "the 1 file in it" : `all ${count} files in it`;
  return [
    files ? `This permanently deletes the project and ${files}. It cannot be undone.` : "This permanently deletes the project. It has no files.",
    hasOpenChapter ? "It includes the file you have open now, which will no longer be able to save here." : "",
  ].filter(Boolean).join(" ");
}

export function describeProjectLoadError(reason) {
  if (reason?.status === 401) return "Your session has expired. Sign in again.";
  if (reason?.code === "workspace_timeout" || reason?.status === 504) return "The server took too long to answer.";
  if (reason?.status >= 500) return "The server is temporarily unavailable.";
  return reason?.message || "The request failed.";
}

/** Runs `task` for every item, at most `limit` at a time. Tasks handle their own errors. */
export async function runLimited(items, limit, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await task(queue.shift());
  }));
}

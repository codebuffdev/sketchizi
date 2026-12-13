// Pure helpers for the Postgres Workspace Dashboard: export payloads, filenames,
// node counts and relative time. No DOM or network access, so they are unit-tested.

import { buildDownloadPayload, slugifyTitle } from "./diagramSize.js";

export const CHAPTER_EXPORT_TYPE = "sketchizi-chapter-v1";
export const PROJECT_BUNDLE_EXPORT_TYPE = "sketchizi-project-bundle-v1";

const CONNECTOR_TYPES = new Set(["arrow", "line", "freedraw"]);

/** Visible "nodes" of a document: live shapes, images and standalone text; not connectors or bound labels. */
export function countNodes(document) {
  const elements = Array.isArray(document?.elements) ? document.elements : [];
  return elements.filter((element) => element && !element.isDeleted && !CONNECTOR_TYPES.has(element.type) && !element.containerId).length;
}

const projectRef = (project) => ({ id: project?.id || "", name: project?.name || "", description: project?.description || "" });
const chapterRef = (chapter, fallbackNumber) => ({
  id: chapter?.id || "",
  name: chapter?.name || chapter?.title || "",
  chapterNumber: Number.isFinite(chapter?.chapterNumber) ? chapter.chapterNumber : fallbackNumber,
  chapterStatus: chapter?.chapterStatus || "up-next",
});

/** One chapter, wrapped with its project so it can be re-imported in context. */
export function buildChapterExport({ project, chapter, document, exportedAt = new Date().toISOString() }) {
  return {
    type: CHAPTER_EXPORT_TYPE,
    exportedAt,
    project: projectRef(project),
    chapter: chapterRef(chapter),
    document: buildDownloadPayload({ name: chapter?.name || chapter?.title, format: chapter?.format }, document),
  };
}

/** Every chapter of a project, in sequence order. `entries` are `{ chapter, document }`. */
export function buildProjectBundle({ project, entries, exportedAt = new Date().toISOString() }) {
  const list = Array.isArray(entries) ? entries : [];
  return {
    type: PROJECT_BUNDLE_EXPORT_TYPE,
    exportedAt,
    project: projectRef(project),
    chapterCount: list.length,
    chapters: list.map(({ chapter, document }, index) => ({
      ...chapterRef(chapter, index + 1),
      document: buildDownloadPayload({ name: chapter?.name || chapter?.title, format: chapter?.format }, document),
    })),
  };
}

export const projectBundleFilename = (projectSlug) => `${slugifyTitle(projectSlug)}-workspace.sketchizi.json`;

/** "Just now", "5 min ago", "3 h ago", "2 d ago", else a short date. "—" when unknown. */
export function formatRelativeTime(value, now = Date.now()) {
  const time = value ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(time)) return "—";
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 45) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days} d ago`;
  return new Date(time).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Latest updated/created timestamp across rows (ISO string) or "". */
export function latestActivity(rows) {
  let best = NaN;
  for (const row of Array.isArray(rows) ? rows : []) {
    const time = new Date(row?.updatedAt || row?.lastUsedAt || row?.createdAt || "").getTime();
    if (Number.isFinite(time) && !(time <= best)) best = time;
  }
  return Number.isFinite(best) ? new Date(best).toISOString() : "";
}

/** Global search across projects: `[{ project, chapter }]`, matching chapter name, project name or "CH 03". */
export function searchWorkspace(projects, chaptersByProject, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return [];
  const hits = [];
  for (const project of projects) {
    const projectHit = String(project.name || "").toLowerCase().includes(needle);
    for (const chapter of chaptersByProject[project.id] || []) {
      const label = `ch ${String(chapter.chapterNumber).padStart(2, "0")}`;
      if (projectHit || String(chapter.name || chapter.title || "").toLowerCase().includes(needle) || label.includes(needle)) hits.push({ project, chapter });
    }
  }
  return hits;
}

/** Port label for the connection pill: ":8090" from the sidecar URL, "" for an external database. */
export function sidecarPortLabel(url) {
  try {
    const parsed = new URL(String(url || ""));
    return parsed.port ? `:${parsed.port}` : "";
  } catch { return ""; }
}

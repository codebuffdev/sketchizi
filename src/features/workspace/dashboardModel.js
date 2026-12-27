// Which files and projects the Dashboard shows, and in what order. Pure, so it is unit-tested.
import { currentName } from "./tabLabel.js";

export const FILE_SORTS = Object.freeze([["mine", "My order"], ["edited", "Last edited"], ["name", "Name"], ["size", "Size"]]);
export const isFileSort = (value) => FILE_SORTS.some(([id]) => id === value);

const timeOf = (value) => { const time = value ? new Date(value).getTime() : NaN; return Number.isFinite(time) ? time : 0; };
const titleOf = (file) => currentName(String(file?.name || file?.title || ""));

/** When a file was last touched: edited or opened, whichever is later. */
export const lastUsedAt = (file) => (timeOf(file?.lastOpenedAt) > timeOf(file?.updatedAt) ? file.lastOpenedAt : file?.updatedAt || file?.createdAt || "");

export function sortFiles(files, sort, bytesOf = () => null) {
  if (sort === "edited") return [...files].sort((a, b) => timeOf(b.updatedAt || b.createdAt) - timeOf(a.updatedAt || a.createdAt));
  if (sort === "name") return [...files].sort((a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { numeric: true, sensitivity: "base" }));
  if (sort === "size") return [...files].sort((a, b) => (bytesOf(b) ?? -1) - (bytesOf(a) ?? -1));
  return files;
}

/** The files used last, across every project: `[{ project, chapter }]`. */
export function recentFiles(projects, filesByProject, count) {
  return projects.flatMap((project) => (filesByProject[project.id] || []).map((chapter) => ({ project, chapter })))
    .sort((a, b) => timeOf(lastUsedAt(b.chapter)) - timeOf(lastUsedAt(a.chapter)))
    .slice(0, count);
}

/** The project a new file goes to when none is on screen: the one in use, else the one changed last. */
export function defaultProjectId(projects, activeProjectId) {
  if (projects.some((project) => project.id === activeProjectId)) return activeProjectId;
  return [...projects].sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt))[0]?.id || "";
}

export const filesLabel = (count) => `${count} file${count === 1 ? "" : "s"}`;
export const searchProjects = (projects, query) => {
  const needle = String(query || "").trim().toLowerCase();
  return needle ? projects.filter((project) => String(project.name || "").toLowerCase().includes(needle)) : [];
};

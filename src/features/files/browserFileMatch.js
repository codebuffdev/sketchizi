import { stampTabOwners, tabProviderKey } from "../workspace/diagramOwnership.js";

const isCloud = ({ cloudSession, cloudDetached } = {}) => Boolean(cloudSession?.active && cloudSession.diagramId && cloudDetached !== true);

/** Whether a tab is saved somewhere it is kept up to date: the cloud, or a disk file. A download is only a copy. */
export const hasOwnPlace = (tab) => isCloud(tab?.snapshot || {}) || Boolean(tab?.snapshot?.file?.handle);

/** What a tab was made from, so that saving the same document again finds the file it already has. "" for a draft. */
export function sourceOfTab(tab) {
  const { cloudSession, file } = tab?.snapshot || {};
  if (isCloud(tab?.snapshot || {})) return `cloud:${tabProviderKey(stampTabOwners([tab])[0])}:${cloudSession.diagramId}`;
  if (file?.id && file.handle) return `disk:${file.id}`;
  return tab?.notionLive?.pageId ? `notion:${tab.notionLive.pageId}` : "";
}

const plain = (name) => String(name || "").trim().toLowerCase();

/**
 * The stored file a tab should go into: { file, sure }, or null for a new one. The copy of the same document is replaced;
 * it is only not `sure` when that copy was edited on its own since, or when nothing but the name is the same.
 * `files` are newest first.
 */
export function matchBrowserFile(files, { source, name, type }) {
  const same = source && files.find((file) => file.source === source);
  if (same) return { file: same, sure: same.copiedAt === undefined || same.copiedAt === same.updatedAt };
  const named = files.find((file) => file.type === type && plain(file.name) === plain(name) && !(source && file.source));
  return named ? { file: named, sure: false } : null;
}

let host = null;
export const registerFileQuestion = (show) => { host = show; return () => { if (host === show) host = null; }; };
/** "replace", "both", or "" when the person changed their mind. */
export const askReplaceFile = (name) => (host ? host(name) : Promise.resolve("both"));
/** The same question for a file on this computer that something else wrote to since it was opened. */
export const askOverwriteChangedFile = (name) => (host ? host(name, {
  text: "It was changed outside Sketchizi since you opened it. Replacing it loses those changes.", replace: "Replace it", both: "Save as another file",
}) : Promise.resolve("both"));

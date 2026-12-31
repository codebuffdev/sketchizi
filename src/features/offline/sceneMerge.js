/**
 * Three-way merge of two versions of a diagram scene.
 *
 * Cloud documents only store LIVE elements (no deleted tombstones), so a plain
 * "higher version wins" merge would resurrect anything one side deleted. The merge
 * therefore uses `baseSigs`: the element signatures (`version:versionNonce`) of the
 * last state this device knew to be on the server. With a base we can tell
 *   - added vs deleted (id absent on one side: was it in the base?),
 *   - which side actually changed an element.
 * Without a base nothing can be proven deleted, so the union is kept: data is
 * never silently dropped.
 *
 * Rules, per element id:
 *   only one side has it
 *     not in base            -> it was added there: keep
 *     in base, other side unchanged   -> the other side deleted it: honour the deletion
 *     in base, this side edited it    -> edit beats delete: keep (counted as contested)
 *   both sides have it
 *     same signature         -> identical
 *     only one side differs from base -> take the side that changed
 *     both changed (or no base)       -> higher `version` wins, tie -> lower `versionNonce`
 *                                        (Excalidraw's own reconcile rule); counted as contested
 */
import { CLOUD_TAB_MODE_KEY } from "../workspace/cloudTabMode.js";
import { documentWithoutPages } from "../workspace/pagesToFrames.js";
import { contentSignatures, mergeOwnContent, sameContent, sign } from "./contentMerge.js";

const signature = (element) => `${element?.version ?? 0}:${element?.versionNonce ?? 0}`;
const isLive = (element) => Boolean(element) && typeof element.id === "string" && !element.isDeleted;

/** id -> "version:versionNonce" for every live element. Stored as the merge base. */
export function elementSignatures(elements) {
  const out = {};
  for (const element of Array.isArray(elements) ? elements : []) {
    if (isLive(element)) out[element.id] = signature(element);
  }
  return out;
}

/** The merge base of a whole document: its elements, and the content of a tab that is not a drawing. */
export const documentSignatures = (document) => ({ ...elementSignatures(document?.elements), ...contentSignatures(document?.extensions) });

/** True when two documents hold the same drawing and the same content of their own. */
export const sameDocument = (a, b) => sameScene(a?.elements, b?.elements) && sameContent(a?.extensions, b?.extensions);

/** True when two element lists describe the same live scene. */
export function sameScene(a, b) {
  const left = elementSignatures(a);
  const right = elementSignatures(b);
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

function pickWinner(local, remote) {
  const lv = Number(local.version ?? 0);
  const rv = Number(remote.version ?? 0);
  if (lv !== rv) return lv > rv ? "local" : "remote";
  return Number(local.versionNonce ?? 0) <= Number(remote.versionNonce ?? 0) ? "local" : "remote";
}

/** Opening a file gives its arrows a new version without changing them: nothing is lost then. */
const looksSame = (a, b) => sign({ ...a, version: 0, versionNonce: 0, updated: 0 }) === sign({ ...b, version: 0, versionNonce: 0, updated: 0 });

export function mergeElements({ local = [], remote = [], baseSigs = null } = {}) {
  const localById = new Map();
  const remoteById = new Map();
  const localOrder = [];
  for (const element of local) if (isLive(element)) { localById.set(element.id, element); localOrder.push(element.id); }
  const remoteOrder = [];
  for (const element of remote) if (isLive(element)) { remoteById.set(element.id, element); remoteOrder.push(element.id); }

  const hasBase = Boolean(baseSigs) && typeof baseSigs === "object";
  const stats = {
    hasBase,
    identical: 0,
    localAdded: 0, remoteAdded: 0,
    localEdited: 0, remoteEdited: 0,
    localDeleted: 0, remoteDeleted: 0, // deletions that were honoured
    contested: 0,
    bothKept: 0, // places in a text where the lines of both sides were kept
  };
  const contestedIds = [];
  const lost = new Map(); // id -> the version that was not chosen, where both sides changed the same element
  const chosen = new Map();
  const ids = [...new Set([...localOrder, ...remoteOrder])];

  for (const id of ids) {
    const l = localById.get(id);
    const r = remoteById.get(id);
    const inBase = hasBase && Object.prototype.hasOwnProperty.call(baseSigs, id);
    const baseSig = inBase ? baseSigs[id] : undefined;

    if (l && !r) {
      if (!inBase) { stats.localAdded += 1; chosen.set(id, l); continue; }
      if (signature(l) === baseSig) { stats.remoteDeleted += 1; continue; } // remote deleted, local untouched
      stats.contested += 1; contestedIds.push(id); stats.localEdited += 1; chosen.set(id, l); // edit beats delete
      continue;
    }
    if (r && !l) {
      if (!inBase) { stats.remoteAdded += 1; chosen.set(id, r); continue; }
      if (signature(r) === baseSig) { stats.localDeleted += 1; continue; } // local deleted, remote untouched
      stats.contested += 1; contestedIds.push(id); stats.remoteEdited += 1; chosen.set(id, r);
      continue;
    }
    const ls = signature(l);
    const rs = signature(r);
    if (ls === rs) { stats.identical += 1; chosen.set(id, l); continue; }
    if (inBase && ls === baseSig) { stats.remoteEdited += 1; chosen.set(id, r); continue; }
    if (inBase && rs === baseSig) { stats.localEdited += 1; chosen.set(id, l); continue; }
    stats.contested += 1; contestedIds.push(id);
    const localWins = pickWinner(l, r) === "local";
    if (localWins) stats.localEdited += 1; else stats.remoteEdited += 1;
    chosen.set(id, localWins ? l : r);
    if (!looksSame(l, r)) lost.set(id, localWins ? r : l);
  }

  let merged = [...chosen.values()];
  // Fractional indices (Excalidraw 0.18) sort lexicographically; use them when every element has one.
  if (merged.length && merged.every((element) => typeof element.index === "string" && element.index)) {
    merged = merged.sort((a, b) => (a.index < b.index ? -1 : a.index > b.index ? 1 : a.id < b.id ? -1 : 1));
  } else {
    const rank = new Map();
    [...localOrder, ...remoteOrder].forEach((id) => { if (!rank.has(id)) rank.set(id, rank.size); });
    merged = merged.sort((a, b) => rank.get(a.id) - rank.get(b.id));
  }
  stats.changedByRemote = stats.remoteAdded + stats.remoteEdited + stats.remoteDeleted;
  return { elements: merged, stats, contestedIds, lost };
}

const referencedFileIds = (elements) => new Set(
  elements.map((element) => element.fileId).filter((id) => typeof id === "string" && id),
);

/** Files are content-addressed by id, so they can never conflict: union, limited to what the scene references. */
export function mergeFiles({ elements, localFiles = {}, remoteFiles = {} }) {
  const wanted = referencedFileIds(elements);
  const files = {};
  for (const id of wanted) {
    if (Object.prototype.hasOwnProperty.call(localFiles || {}, id)) files[id] = localFiles[id];
    else if (Object.prototype.hasOwnProperty.call(remoteFiles || {}, id)) files[id] = remoteFiles[id];
  }
  return files;
}

/**
 * @param {{ local: object, remote: object, baseSigs?: object|null }} input documents shaped like cloud documents
 * @returns {{ document: object, losing: object|null, stats: object, contestedIds: string[] }}
 *   `losing`: the same document with the versions that were not chosen, to keep as a copy. Null when nothing was lost.
 */
export function mergeScenes({ local, remote, baseSigs = null }) {
  // The remote copy was read without pages; an edit that waited offline can still hold them.
  const localDoc = documentWithoutPages(local) || {};
  const remoteDoc = remote || {};
  const { elements, stats, contestedIds, lost } = mergeElements({ local: localDoc.elements, remote: remoteDoc.elements, baseSigs });
  const files = mergeFiles({ elements, localFiles: localDoc.files, remoteFiles: remoteDoc.files });
  const document = {
    ...remoteDoc,
    ...localDoc, // local viewport/appState/session history are the person's latest
    elements,
    files,
    appState: { ...(remoteDoc.appState || {}), ...(localDoc.appState || {}) },
    metadata: { ...(remoteDoc.metadata || {}), ...(localDoc.metadata || {}) },
    extensions: { ...(remoteDoc.extensions || {}), ...(localDoc.extensions || {}) },
    format: remoteDoc.format || localDoc.format || "excalidraw",
  };
  const lostContent = []; // where both sides changed the same thing in a tab's own content, this side's is chosen
  const own = mergeOwnContent({ local: localDoc.extensions, remote: remoteDoc.extensions, baseSigs, stats, contestedIds, lost: lostContent });
  if (own) document.extensions[CLOUD_TAB_MODE_KEY] = own;
  stats.lost = lost.size + lostContent.length;
  let losing = null;
  if (stats.lost) {
    const versions = elements.map((element) => lost.get(element.id) || element);
    losing = { ...document, elements: versions, files: mergeFiles({ elements: versions, localFiles: localDoc.files, remoteFiles: remoteDoc.files }) };
    if (lostContent.length) losing.extensions = { ...document.extensions, [CLOUD_TAB_MODE_KEY]: remoteDoc.extensions[CLOUD_TAB_MODE_KEY] };
  }
  stats.changedByRemote = stats.remoteAdded + stats.remoteEdited + stats.remoteDeleted;
  return { document, losing, stats, contestedIds };
}

/** One-line description for toasts / the sync panel. */
export function describeMerge(stats) {
  if (!stats) return "";
  const parts = [];
  const added = stats.remoteAdded;
  const edited = stats.remoteEdited;
  const removed = stats.remoteDeleted;
  if (added) parts.push(`${added} added`);
  if (edited) parts.push(`${edited} edited`);
  if (removed) parts.push(`${removed} removed`);
  const base = parts.length ? `Merged changes from another session (${parts.join(", ")}).` : "Merged with the latest saved version.";
  if (stats.bothKept) return `${base} Lines changed in both places are both kept.`;
  if (stats.lost) return `${base} ${stats.lost} item${stats.lost === 1 ? " was" : "s were"} edited in both places; the other version is kept in a conflicted copy.`;
  return base;
}

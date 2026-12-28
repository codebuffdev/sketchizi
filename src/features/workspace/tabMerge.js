// Several windows (a browser tab, a second one, the installed app) share one stored list of open tabs. Each window only
// ever changes its own part of it: a tab carries a revision, "<window>.<number>", that is new whenever its content is.
import { sceneFingerprint } from "./cloudSaveGuard.js";
import { elementsVersionKey } from "../canvas/elementsVersionKey.js";
import { isMarkdownTab, isNetworkTab, isThinkingTab } from "./cloudTabMode.js";

const scenes = new WeakMap(); // elements -> { key, files, print }: most tabs do not change between two saves
const jsons = new WeakMap(); // a board or a network -> its text; both are replaced, never edited in place

function printScene(elements, files) {
  if (!Array.isArray(elements)) return "";
  const key = elementsVersionKey(elements);
  const ids = Object.keys(files || {}).join(",");
  const known = scenes.get(elements);
  if (known && known.key === key && known.ids === ids) return known.print;
  const print = sceneFingerprint(elements, files);
  scenes.set(elements, { key, ids, print });
  return print;
}

function printJson(value) {
  if (!value || typeof value !== "object") return "";
  if (!jsons.has(value)) jsons.set(value, JSON.stringify(value));
  return jsons.get(value);
}

/** What someone made in a tab, as a list to compare. The camera, open menus and sync states do not count. */
export function signTab(tab) {
  const { snapshot = null } = tab || {};
  return [
    JSON.stringify([
      tab?.name, tab?.type, tab?.mode, tab?.startDate, Boolean(tab?.pinned), tab?.todoItems || [], tab?.browserFileId || "", tab?.markdownDoc?.title || "",
      snapshot?.cloudSession?.active ? snapshot.cloudSession.diagramId : "", snapshot?.file?.id || snapshot?.file?.name || "",
      snapshot?.systemDesign?.active ? snapshot.systemDesign : null, snapshot?.appState?.viewBackgroundColor || "",
    ]),
    printScene(snapshot?.elements, snapshot?.files),
    isMarkdownTab(tab) ? String(tab.markdownDoc?.text ?? "") : isThinkingTab(tab) ? printJson(tab.thinkingBoard) : isNetworkTab(tab) ? printJson(tab.networkLab) : "",
  ];
}

export const sameSign = (a, b) => Boolean(a && b) && a.every((part, index) => part === b[index]);
export const writtenBy = (rev, windowId) => String(rev || "").startsWith(`${windowId}.`);
export const revNumber = (rev) => Number(String(rev || "").split(".")[1]) || 0;

/** A cloud tab is merged by the server, so an older local copy of it is worth nothing. */
export const isCloudTab = (tab) => Boolean(tab?.snapshot?.cloudSession?.active && tab.snapshot.cloudSession.diagramId);

/** The stored tabs whose current version comes from another window, as ids. */
export const idsFromOthers = ({ revs, known, windowId }) => Object.keys(revs).filter((id) => revs[id] !== known.get(id)?.rev && !writtenBy(revs[id], windowId));

/**
 * What to store when a window saves its tabs.
 *   tabs      this window's tabs            revs / stored   what is stored: id -> revision, and the tabs themselves
 *   known     id -> { rev, sign } as this window last read or wrote it
 * Returns { tabs, revs, known, changed, replaced }: `changed` are the tabs with new content, `replaced` the stored
 * versions that lose against an edit made here and have to be kept somewhere else.
 */
export function planTabWrite({ tabs, revs, stored = [], known, windowId, rev, freshId = null }) {
  const byId = new Map(stored.map((tab) => [tab?.id, tab]));
  const plan = { tabs: [], revs: {}, known: new Map(), changed: [], replaced: [] };
  const keep = (tab, id = tab.id) => { plan.tabs.push({ ...tab, id, active: false }); plan.revs[id] = revs[tab.id]; };
  for (const tab of tabs) {
    const { id } = tab;
    const sign = signTab(tab);
    const base = known.get(id);
    const edited = !base || !sameSign(sign, base.sign);
    const theirs = revs[id] !== undefined && revs[id] !== base?.rev && !writtenBy(revs[id], windowId) ? byId.get(id) : null;
    if (theirs && !edited) {
      // Another window went on with it, this one only shows it: their version stays, and this window still has to see it.
      plan.tabs.push({ ...theirs, active: tab.active });
      plan.revs[id] = revs[id];
      plan.known.set(id, base);
      continue;
    }
    const same = theirs ? sameSign(sign, signTab(theirs)) : !edited;
    if (theirs && !same) {
      if (freshId) keep(theirs, freshId(theirs)); // this window never read the stored tabs: the id only looks the same
      else if (!isCloudTab(theirs)) plan.replaced.push(theirs);
    }
    plan.tabs.push(tab);
    plan.revs[id] = same ? (theirs ? revs[id] : base.rev) : rev;
    plan.known.set(id, { rev: plan.revs[id], sign });
    if (!same) plan.changed.push(tab);
  }
  const mine = new Set(tabs.map((tab) => tab.id));
  for (const tab of stored) {
    if (!tab?.id || mine.has(tab.id)) continue;
    const base = known.get(tab.id);
    // Closed here, unless another window has changed it since.
    if (base && (revs[tab.id] === base.rev || writtenBy(revs[tab.id], windowId))) continue;
    keep(tab);
  }
  return plan;
}

/**
 * Puts the last edits of a window that was closed back into the stored tabs. `leaving` is what it could still write
 * down: { windowId, number, tabs, known: id -> rev, removed }. An edit that lost a race with another window goes to
 * `replaced`.
 */
export function applyLeaving(stored, revs, leaving) {
  const replaced = [];
  let tabs = stored.filter((tab) => !(leaving.removed || []).includes(tab.id) || revs[tab.id] !== leaving.known?.[tab.id]);
  for (const tab of leaving.tabs || []) {
    const now = revs[tab.id];
    const saved = writtenBy(now, leaving.windowId) && revNumber(now) > leaving.number;
    if (saved) continue;
    const index = tabs.findIndex((item) => item.id === tab.id);
    if (index >= 0 && now !== leaving.known?.[tab.id] && !writtenBy(now, leaving.windowId)) { if (!isCloudTab(tab)) replaced.push(tab); continue; }
    const before = tabs[index];
    const next = tab.snapshot ? { ...tab, snapshot: { ...tab.snapshot, files: { ...(before?.snapshot?.files || {}), ...(tab.snapshot.files || {}) } } } : tab;
    tabs = index < 0 ? [...tabs, next] : tabs.map((item, n) => (n === index ? next : item));
  }
  return { tabs, replaced };
}

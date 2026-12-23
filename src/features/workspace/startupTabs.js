// What a page load shows first: the tabs saved on this device, then the server's newer copy of each cloud tab.
import { createTabDates, getLocalDateString, normalizeTabDates } from "../canvas/canvasStartDate.js";
import { getPages } from "../pages/pageModel.js";
import { orderTabsByPin } from "./tabPinning.js";
import { sceneFingerprint } from "./cloudSaveGuard.js";

/** The saved tab list as the app expects it: dates filled in, Pages tabs recognised, pinned tabs first. */
export function normalizeStoredTabs(stored, today = getLocalDateString()) {
  return orderTabsByPin(stored.map((tab) => {
    const normalized = { ...tab, ...normalizeTabDates(tab, today) };
    if (normalized.type === "pages" || normalized.type === "page") return { ...normalized, type: "pages" };
    if (normalized.type) return normalized;
    const hasPageChapters = (Array.isArray(normalized.chapters) && normalized.chapters.length > 0)
      || (Array.isArray(normalized.snapshot?.chapters) && normalized.snapshot.chapters.length > 0)
      || getPages(normalized.snapshot?.elements || []).length > 0;
    return hasPageChapters ? { ...normalized, type: "pages" } : normalized;
  }));
}

const holdsCloudDiagram = (tab, id) => Boolean(tab.snapshot?.cloudSession?.active) && tab.snapshot.cloudSession.diagramId === id;

/** The tab to open with: the one holding the diagram in the address, else the one that was active. */
export function pickStartupTab(tabs, cloudDiagramId = "") {
  return (cloudDiagramId && tabs.find((tab) => holdsCloudDiagram(tab, cloudDiagramId))) || tabs.find((tab) => tab.active) || tabs[0] || null;
}

export const createFirstTab = () => ({ id: "canvas-1", name: "Canvas 1", ...createTabDates(), snapshot: null, dirty: false });

const UNSAVED = ["pending", "saving", "conflict"];
export const hasUnsavedCloudState = (state) => UNSAVED.includes(state);

/** Elements only: images arrive separately from this device's cache and are not an edit. */
const contentOf = (elements) => sceneFingerprint(elements);
export const isSameContent = (a, b) => contentOf(a) === contentOf(b);

/**
 * What to do with the server's copy of a tab that has been on screen since the page loaded.
 *  - "ignore": this page has already saved something newer.
 *  - "keep":   the person edited the tab meanwhile. Their version stays, and the normal save merges the two.
 *  - "same":   nothing to redraw.
 *  - "replace": the server has something else and the tab is untouched.
 */
export function planCloudRefresh({ shownElements, currentElements, remoteElements, startState, currentState, knownRevision, remoteRevision }) {
  if (Number(knownRevision) > Number(remoteRevision)) return "ignore";
  const edited = !isSameContent(currentElements, shownElements)
    || hasUnsavedCloudState(currentState) || (currentState === "error" && startState !== "error");
  if (edited) return "keep";
  return isSameContent(remoteElements, shownElements) ? "same" : "replace";
}

import { hasOwnContent } from "./tabContent.js";
/**
 * Pure decisions for closing a canvas tab. Keeping them outside App.jsx lets
 * the last-tab scenario be regression-tested without mounting Excalidraw.
 */

/** Work out what remains after closing `closingId` and which tab becomes active. */
export function resolveTabClose({ tabs = [], closingId, activeId = "" } = {}) {
  const list = Array.isArray(tabs) ? tabs : [];
  const index = list.findIndex((tab) => tab?.id === closingId);
  if (index < 0) return { found: false, remainingTabs: list, nextActiveId: activeId, returnToWelcome: false };
  const remainingTabs = list.filter((tab) => tab?.id !== closingId);
  if (remainingTabs.length === 0) {
    return { found: true, remainingTabs, nextActiveId: "", returnToWelcome: true };
  }
  const closingActive = closingId === activeId;
  const nextActive = closingActive ? (list[index - 1] || remainingTabs[0]) : null;
  return {
    found: true,
    remainingTabs,
    nextActiveId: nextActive ? nextActive.id : activeId,
    returnToWelcome: false,
  };
}

/**
 * The canvas may only be mounted while an open tab owns it. A stale active id
 * that no longer matches a tab must never keep the old scene on screen.
 */
export function hasMountableCanvas({ tabs = [], activeCanvasId = "" } = {}) {
  if (!activeCanvasId) return false;
  return (Array.isArray(tabs) ? tabs : []).some((tab) => tab?.id === activeCanvasId);
}


const DEFAULT_UNTITLED_NAMES = /^(?:untitled(?: page| canvas| drawing| board)?|page [0-9]+|canvas [0-9]+|storyboard [0-9]+|(?:markdown|notebook)(?: [0-9]+)?|(?:thinking board|brainstorm)(?: [0-9]+)?|network(?: [0-9]+)?)$/i;

/**
 * A pristine tab has nothing drawn on it, no name of its own and no dirty state.
 */
export function isPristineCanvas({ tab, snapshot, elements, dirty = false } = {}) {
  const source = snapshot || tab?.snapshot || {};
  const scene = Array.isArray(elements) ? elements : (Array.isArray(source.elements) ? source.elements : []);
  if (dirty || tab?.dirty || source.fileDirty || source.documentDirty || source.dirty || source.systemDesign?.active) return false;
  // Notion-backed tabs and non-canvas tabs carry their content outside the Excalidraw scene.
  if (tab?.notionLive) return false;
  if (hasOwnContent(tab)) return false;

  const live = scene.filter((element) => element && !element.isDeleted);
  if (live.length) return false;

  const tabName = String(tab?.name || "").trim();
  if (tabName && !DEFAULT_UNTITLED_NAMES.test(tabName)) return false;

  return true;
}

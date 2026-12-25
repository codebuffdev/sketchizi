// Remembers which workspace mode (Storyboards, ...) a cloud diagram was authored in.
//
// The cloud document used to carry only elements/appState/files, so a Storyboards tab saved fine
// but reopened as a plain Infinity canvas: the tab `type`/`mode` ("frames") lived only in the
// browser's local tab store. The mode now rides in `document.extensions`, which the backend stores
// verbatim, so it survives a refresh, a new browser and the split-file storage.

export const CLOUD_TAB_MODE_KEY = "sketchiziWorkspace";
export const STORYBOARD_TAB_MODE = "frames"; // stored value; the UI label is "Storyboards"

const STORYBOARD_ALIASES = new Set(["frames", "storyboards", "storyboard"]);
export const THINKING_TAB_MODE = "thinking";
const THINKING_BOARD_KEY = "thinkingBoard";
export const NETWORK_TAB_MODE = "network";
const NETWORK_LAB_KEY = "networkLab";
export const AI_LAB_TAB_MODE = "ai-lab";
const AI_LAB_KEY = "aiLab";
export const MARKDOWN_TAB_MODE = "markdown";
const MARKDOWN_DOC_KEY = "markdownDoc";
export const SYSTEM_DESIGN_TAB_MODE = "system-design";
const PAGE_MARKER = "sketchiziPage";
const FRAME_ORDER_KEY = "frameOrder";

/** Maps any accepted spelling to the canonical stored mode, or "" when it is not a Storyboards alias. */
export function normalizeStoryboardMode(value) {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return STORYBOARD_ALIASES.has(text) ? STORYBOARD_TAB_MODE : "";
}

/** True for a tab object whose type or mode is Storyboards (or its legacy "frames" spelling). */
export function isStoryboardTab(tab) {
  return Boolean(normalizeStoryboardMode(tab?.type) || normalizeStoryboardMode(tab?.mode));
}

/** True for a Thinking Board tab (its content is DOM data on the tab, not Excalidraw elements). */
export function isThinkingTab(tab) {
  return tab?.type === THINKING_TAB_MODE || tab?.mode === THINKING_TAB_MODE;
}

/** True for a Markdown tab (its text is DOM data on the tab, not Excalidraw elements). */
export function isMarkdownTab(tab) {
  return tab?.type === MARKDOWN_TAB_MODE || tab?.mode === MARKDOWN_TAB_MODE;
}

/** True for a Network tab (its machines and cables are data on the tab, not Excalidraw elements). */
export function isNetworkTab(tab) {
  return tab?.type === NETWORK_TAB_MODE || tab?.mode === NETWORK_TAB_MODE;
}

/** True for an AI Lab tab (its settings, answers, notes and code are data on the tab, not Excalidraw elements). */
export function isAiLabTab(tab) {
  return tab?.type === AI_LAB_TAB_MODE || tab?.mode === AI_LAB_TAB_MODE;
}

/** True for a tab made as System Design (not a canvas that merely has the studio open). */
export function isSystemDesignTab(tab) {
  return tab?.type === SYSTEM_DESIGN_TAB_MODE || tab?.mode === SYSTEM_DESIGN_TAB_MODE;
}

/**
 * Returns `extensions` with the tab mode recorded. Infinity and Pages tabs are returned untouched
 * (never adding keys to their existing documents; Pages is recognised by its page frames), and a stale marker is
 * removed when a tab changes back to one of those.
 */
export function withTabModeExtension(extensions, tab) {
  const base = extensions && typeof extensions === "object" && !Array.isArray(extensions) ? extensions : {};
  const existing = base[CLOUD_TAB_MODE_KEY];
  if (isThinkingTab(tab)) {
    // The board itself rides in the extensions (stored verbatim by every storage target).
    return {
      ...base,
      [CLOUD_TAB_MODE_KEY]: {
        ...(existing && typeof existing === "object" ? existing : {}),
        tabMode: THINKING_TAB_MODE,
        ...(tab.thinkingBoard ? { [THINKING_BOARD_KEY]: tab.thinkingBoard } : {}),
      },
    };
  }
  if (isMarkdownTab(tab)) {
    return {
      ...base,
      [CLOUD_TAB_MODE_KEY]: {
        ...(existing && typeof existing === "object" ? existing : {}),
        tabMode: MARKDOWN_TAB_MODE,
        ...(tab.markdownDoc ? { [MARKDOWN_DOC_KEY]: tab.markdownDoc } : {}),
      },
    };
  }
  if (isNetworkTab(tab)) {
    return {
      ...base,
      [CLOUD_TAB_MODE_KEY]: {
        ...(existing && typeof existing === "object" ? existing : {}),
        tabMode: NETWORK_TAB_MODE,
        ...(tab.networkLab ? { [NETWORK_LAB_KEY]: tab.networkLab } : {}),
      },
    };
  }
  if (isAiLabTab(tab)) {
    return {
      ...base,
      [CLOUD_TAB_MODE_KEY]: {
        ...(existing && typeof existing === "object" ? existing : {}),
        tabMode: AI_LAB_TAB_MODE,
        ...(tab.aiLab ? { [AI_LAB_KEY]: tab.aiLab } : {}),
      },
    };
  }
  if (isStoryboardTab(tab)) {
    return { ...base, [CLOUD_TAB_MODE_KEY]: { ...(existing && typeof existing === "object" ? existing : {}), tabMode: STORYBOARD_TAB_MODE } };
  }
  if (isSystemDesignTab(tab)) {
    return { ...base, [CLOUD_TAB_MODE_KEY]: { ...(existing && typeof existing === "object" ? existing : {}), tabMode: SYSTEM_DESIGN_TAB_MODE } };
  }
  if (existing && typeof existing === "object" && "tabMode" in existing) {
    const { tabMode: _drop, ...rest } = existing;
    const next = { ...base };
    if (Object.keys(rest).length) next[CLOUD_TAB_MODE_KEY] = rest; else delete next[CLOUD_TAB_MODE_KEY];
    return next;
  }
  return base;
}

const isLiveBoardFrame = (element) =>
  Boolean(element) && element.type === "frame" && !element.isDeleted && !element.customData?.[PAGE_MARKER];

/**
 * Decides the tab mode for a freshly loaded cloud document.
 *  1. Explicit marker in extensions (documents saved by this version).
 *  2. Heuristic for storyboards saved before the marker existed: at least one live, non-Pages
 *     frame carrying the storyboard `frameOrder` index.
 * Returns the marked mode, "frames" or "" (leave the tab as a normal canvas).
 */
export function resolveCloudTabMode(document) {
  if (document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode === THINKING_TAB_MODE) return THINKING_TAB_MODE;
  if (document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode === MARKDOWN_TAB_MODE) return MARKDOWN_TAB_MODE;
  if (document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode === NETWORK_TAB_MODE) return NETWORK_TAB_MODE;
  if (document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode === AI_LAB_TAB_MODE) return AI_LAB_TAB_MODE;
  if (document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode === SYSTEM_DESIGN_TAB_MODE) return SYSTEM_DESIGN_TAB_MODE;
  const marked = normalizeStoryboardMode(document?.extensions?.[CLOUD_TAB_MODE_KEY]?.tabMode);
  if (marked) return marked;
  const elements = Array.isArray(document?.elements) ? document.elements : [];
  const hasOrderedFrame = elements.some((element) =>
    isLiveBoardFrame(element) && Number.isFinite(element.customData?.[FRAME_ORDER_KEY]));
  return hasOrderedFrame ? STORYBOARD_TAB_MODE : "";
}

/** The Markdown text stored in a cloud document, or null when the document is not a Markdown chapter. */
export function readMarkdownText(document) {
  if (resolveCloudTabMode(document) !== MARKDOWN_TAB_MODE) return null;
  const text = document?.extensions?.[CLOUD_TAB_MODE_KEY]?.[MARKDOWN_DOC_KEY]?.text;
  return typeof text === "string" ? text : "";
}

/** Tab fields to merge when a loaded document resolves to a mode; empty object otherwise. */
export function tabPatchForMode(mode, document = null) {
  if (mode === THINKING_TAB_MODE) {
    const board = document?.extensions?.[CLOUD_TAB_MODE_KEY]?.[THINKING_BOARD_KEY];
    return { type: THINKING_TAB_MODE, mode: THINKING_TAB_MODE, ...(board ? { thinkingBoard: board } : {}) };
  }
  if (mode === MARKDOWN_TAB_MODE) {
    const markdownDoc = document?.extensions?.[CLOUD_TAB_MODE_KEY]?.[MARKDOWN_DOC_KEY];
    return { type: MARKDOWN_TAB_MODE, mode: MARKDOWN_TAB_MODE, ...(markdownDoc ? { markdownDoc } : {}) };
  }
  if (mode === NETWORK_TAB_MODE) {
    const networkLab = document?.extensions?.[CLOUD_TAB_MODE_KEY]?.[NETWORK_LAB_KEY];
    return { type: mode, mode, ...(networkLab ? { networkLab } : {}) };
  }
  if (mode === AI_LAB_TAB_MODE) {
    const aiLab = document?.extensions?.[CLOUD_TAB_MODE_KEY]?.[AI_LAB_KEY];
    return { type: mode, mode, ...(aiLab ? { aiLab } : {}) };
  }
  if (mode === SYSTEM_DESIGN_TAB_MODE) return { type: mode, mode };
  const normalized = normalizeStoryboardMode(mode);
  return normalized ? { type: normalized, mode: normalized } : {};
}

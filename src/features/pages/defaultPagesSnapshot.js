import { convertToExcalidrawElements } from "../canvas/convertElements.js";
import { DEFAULT_SYSTEM_DESIGN_TAB_STATE } from "../system-design/systemDesignTabState.js";
import { DEFAULT_PAGE_SIZE, pageSkeleton } from "./pageModel.js";

/** The content of a new Pages tab: one empty page the size of the window. */
export function createDefaultPagesSnapshot(api, existingChapter = null) {
  const chapterId = existingChapter?.id || crypto.randomUUID();
  const title = existingChapter?.title || "Untitled Page";
  const appState = api?.getAppState?.() || {};
  const size = {
    width: Math.max(320, Math.round(appState.width || (typeof window !== "undefined" ? window.innerWidth : 0) || DEFAULT_PAGE_SIZE.width)),
    height: Math.max(320, Math.round(appState.height || (typeof window !== "undefined" ? window.innerHeight : 0) || DEFAULT_PAGE_SIZE.height)),
  };
  const elements = convertToExcalidrawElements(pageSkeleton([], size, chapterId), { regenerateIds: false })
    .map(element => element.id === chapterId ? {
      ...element,
      name: title,
      customData: {
        ...element.customData,
        pageOrder: 1,
        activeChapterId: chapterId,
        chapterTitle: title,
        tagline: existingChapter?.subtitle || "",
        completed: Boolean(existingChapter?.completed),
        paperTexture: existingChapter?.paperTexture || "dots",
      },
    } : element);
  const chapter = {
    ...(existingChapter || {}),
    id: chapterId,
    num: existingChapter?.num ?? "01",
    title,
    subtitle: existingChapter?.subtitle || "",
    completed: Boolean(existingChapter?.completed),
    paperTexture: existingChapter?.paperTexture || "dots",
    elements,
    appState: existingChapter?.appState || {},
  };
  return {
    elements,
    chapters: [chapter],
    activeChapterId: chapterId,
    appState: { viewBackgroundColor: api?.getAppState?.().viewBackgroundColor || "#ffffff", scrollX: 0, scrollY: 0, zoom: { value: 1 } },
    files: {}, metadata: {}, extensions: {}, format: "excalidraw",
    systemDesign: { ...DEFAULT_SYSTEM_DESIGN_TAB_STATE },
    file: null, cloudSession: { active: false, diagramId: "", projectId: "", revision: null, name: "" },
    cloudDetached: true, cloudSaveState: { state: "inactive", error: "" }, cloudDocumentName: "Cloud diagram",
  };
}

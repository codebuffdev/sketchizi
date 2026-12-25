// Pictures of saved files for the Dashboard: what kind of file it is, and a small image of a canvas in its real colours.
// Drawn one at a time while the browser is idle, only for cards on screen, and remembered until the file changes.
import { useEffect, useState } from "react";
import { getPages } from "../pages/pageModel.js";
import { hasSystemDesignContent } from "../system-design/sceneModel.js";
import { MARKDOWN_TAB_MODE, NETWORK_TAB_MODE, STORYBOARD_TAB_MODE, SYSTEM_DESIGN_TAB_MODE, THINKING_TAB_MODE, readMarkdownText, resolveCloudTabMode, tabPatchForMode } from "./cloudTabMode.js";
import { computeDocumentBytes, loadFullDocument, writeSizeCache } from "./diagramSize.js";
import { workspaceClient } from "./workspaceClient.js";

const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 400;
const MAX_REMEMBERED = 160;

export const FILE_KIND_LABELS = Object.freeze({
  canvas: "Canvas", pages: "Pages", [SYSTEM_DESIGN_TAB_MODE]: "System design", network: "Network", frames: "Storyboard", thinking: "Thinking board", markdown: "Markdown page",
});

/** The kinds a new file can be: storyboards are only opened, not made any more. */
export const NEW_FILE_LABELS = Object.freeze(Object.fromEntries(Object.entries(FILE_KIND_LABELS).filter(([kind]) => kind !== STORYBOARD_TAB_MODE)));

/** One of FILE_KIND_LABELS: what the file opens as. "" while the document is not known. */
export function fileKind(document) {
  if (!document) return "";
  const mode = resolveCloudTabMode(document);
  if (Object.hasOwn(FILE_KIND_LABELS, mode)) return mode;
  const elements = Array.isArray(document.elements) ? document.elements.filter(Boolean) : [];
  if (getPages(elements).length) return "pages";
  return hasSystemDesignContent(elements) ? SYSTEM_DESIGN_TAB_MODE : "canvas";
}

/** What to picture: everything, or for Pages the first page with something on it (pages lie thousands of pixels apart). */
export function previewElements(elements) {
  const live = (Array.isArray(elements) ? elements : []).filter((element) => element && !element.isDeleted);
  const pages = getPages(live);
  if (!pages.length) return live;
  for (const page of pages) {
    const content = live.filter((element) => element.frameId === page.id && !element.customData?.sketchiziPagePaper);
    if (content.length) return content.map((element) => ({ ...element, frameId: null }));
  }
  return live.filter((element) => !pages.includes(element) && !element.customData?.sketchiziPagePaper);
}

/** The size a `width` x `height` drawing is painted at, so that it fits a card and is never blown up. */
export function previewDimensions(width, height) {
  const scale = Math.min(2, PREVIEW_WIDTH / Math.max(1, width), PREVIEW_HEIGHT / Math.max(1, height));
  return { width: Math.max(1, width * scale), height: Math.max(1, height * scale), scale };
}

const finite = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
/** Boxes standing for the cards and groups of a thinking board, with the area they cover. Null when it has none. */
export function thinkingPreview(board, colorOf) {
  const box = (item, w, h, group) => ({
    x: finite(item?.x, 0), y: finite(item?.y, 0), width: Math.max(1, finite(item?.width, w)), height: Math.max(1, finite(item?.height, h)),
    color: colorOf?.(item, group) || "#64748b", group, title: group ? "" : String(item?.title || item?.body || "").slice(0, 28),
  });
  const list = (rows) => (Array.isArray(rows) ? rows.filter(Boolean).slice(0, 120) : []);
  const boxes = [...list(board?.clusters).map((item) => box(item, 420, 300, true)), ...list(board?.cards).map((item) => box(item, 260, 112, false))];
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y));
  return { boxes, x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y };
}

async function drawCanvas(document, dark) {
  const elements = previewElements(document?.elements);
  if (!elements.length) return "";
  const { exportSceneToBlob } = await import("../export/sceneExport.js");
  const blob = await exportSceneToBlob({
    elements, files: document.files || {}, exportPadding: 24, getDimensions: previewDimensions,
    appState: { exportBackground: false, viewBackgroundColor: "#ffffff", exportWithDarkMode: dark },
  });
  return URL.createObjectURL(blob);
}

const remembered = new Map(); // `${id}:${updatedAt}:${dark}` -> { kind, url, text, board, elements }
const keyOf = (file, dark) => `${file.id}:${file.updatedAt || ""}:${dark ? "dark" : "light"}`;
function remember(key, preview) {
  remembered.set(key, preview);
  while (remembered.size > MAX_REMEMBERED) {
    const [oldest, { url }] = remembered.entries().next().value;
    remembered.delete(oldest);
    if (url) URL.revokeObjectURL(url);
  }
}

const jobs = [];
let working = false;
const idle = () => new Promise((resolve) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(resolve, { timeout: 400 }); else setTimeout(resolve, 16);
});
async function work() {
  if (working) return;
  working = true;
  while (jobs.length) {
    const job = jobs.shift();
    if (job.cancelled) continue;
    await idle();
    await job.run();
  }
  working = false;
}

async function makePreview(file, dark) {
  const key = keyOf(file, dark);
  if (remembered.has(key)) return remembered.get(key);
  const { document } = await loadFullDocument(file, workspaceClient.getDiagram);
  const bytes = computeDocumentBytes(document);
  if (bytes !== null) writeSizeCache({ [file.id]: bytes });
  const kind = fileKind(document);
  const preview = { kind, url: "", text: null, board: null };
  if (kind === MARKDOWN_TAB_MODE) preview.text = readMarkdownText(document);
  else if (kind === THINKING_TAB_MODE) preview.board = tabPatchForMode(kind, document).thinkingBoard || null;
  else if (kind === NETWORK_TAB_MODE) preview.lab = tabPatchForMode(kind, document).networkLab || null;
  else preview.url = await drawCanvas(document, dark);
  remember(key, preview);
  return preview;
}

/** The preview of a file once `wanted` (its card is on screen): null while it is being made, `{ failed: true }` if it cannot be. */
export function useFilePreview(file, { dark, wanted }) {
  const key = keyOf(file, dark);
  const [made, setMade] = useState({ key: "", preview: null });
  const known = remembered.get(key) || (made.key === key ? made.preview : null);
  useEffect(() => {
    if (!wanted || remembered.has(key)) return undefined;
    const job = {
      cancelled: false,
      run: async () => {
        let preview;
        try { preview = await makePreview(file, dark); } catch { preview = { failed: true, kind: fileKind(file.document) }; }
        if (!job.cancelled) setMade({ key, preview });
      },
    };
    jobs.push(job);
    void work();
    return () => { job.cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, wanted]);
  return known;
}

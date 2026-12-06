/**
 * Excalidraw glue for the Markdown Text Box. A committed box is a real `image` element whose bitmap is painted
 * by renderMarkdownBoxImage() and whose Markdown lives in customData.markdownBox, so it pans, zooms, selects,
 * drags, resizes, duplicates, syncs, saves and exports like any image.
 */
import { CaptureUpdateAction, convertToExcalidrawElements } from "@excalidraw/excalidraw";
import { putCachedFiles } from "../../workspace/binaryFileCache.js";
import { renderMarkdownBoxImage } from "./markdownBoxRenderer.js";
import { MARKDOWN_BOX_DATA_KEY, findMarkdownBoxes, markdownBoxFileId, normalizeMarkdownBoxData, isMarkdownBoxElement } from "./markdownBoxModel.js";

const nonce = () => Math.floor(Math.random() * 2147483647);

/** Paint the bitmap + register it with the editor. Async because Mermaid diagrams render asynchronously. */
export async function prepareMarkdownBoxAsset(api, rawData) {
  const data = normalizeMarkdownBoxData(rawData);
  const rendered = await renderMarkdownBoxImage(data);
  const boxed = { ...data, box: { width: rendered.width, height: rendered.height } };
  const fileId = markdownBoxFileId(boxed, rendered.diagramState);
  const file = { id: fileId, dataURL: rendered.dataURL, mimeType: "image/png", created: Date.now(), lastRetrieved: Date.now() };
  api.addFiles?.([file]);
  putCachedFiles({ [fileId]: file }).catch(() => {});
  return { data: boxed, fileId, width: rendered.width, height: rendered.height };
}

/** Insert a new box with its top-left corner at (x, y); resolves to the element. */
export async function insertMarkdownBox(api, { x, y, source = "", theme, width, style, ...text }) {
  const asset = await prepareMarkdownBoxAsset(api, { source, theme, width, style, ...text });
  const [element] = convertToExcalidrawElements([{
    type: "image",
    x,
    y,
    width: asset.width,
    height: asset.height,
    fileId: asset.fileId,
    status: "saved",
    customData: { [MARKDOWN_BOX_DATA_KEY]: asset.data },
  }]);
  api.updateScene({
    elements: [...api.getSceneElements(), element],
    appState: { selectedElementIds: { [element.id]: true }, activeTool: { type: "selection", customType: null, locked: false, lastActiveTool: null } },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
  return element;
}

const mapElement = (api, id, fn) => api.getSceneElementsIncludingDeleted().map((element) => (element.id === id ? fn(element) : element));

/** Replace a box's content. The top-left corner stays put; `scale` carries the user's canvas resize. */
export async function updateMarkdownBox(api, id, rawData, { capture = CaptureUpdateAction.IMMEDIATELY, select = true, scale = 1 } = {}) {
  const asset = await prepareMarkdownBoxAsset(api, rawData);
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1;
  api.updateScene({
    elements: mapElement(api, id, (element) => ({
      ...element,
      width: asset.width * factor,
      height: asset.height * factor,
      fileId: asset.fileId,
      crop: null,
      status: "saved",
      opacity: 100,
      customData: { ...(element.customData || {}), [MARKDOWN_BOX_DATA_KEY]: asset.data },
      version: (Number(element.version) || 0) + 1,
      versionNonce: nonce(),
      updated: Date.now(),
    })),
    ...(select ? { appState: { selectedElementIds: { [id]: true } } } : {}),
    captureUpdate: capture,
  });
}

/**
 * Re-wrap boxes the user just resized. Each target is { element, width }: the box is repainted at that width
 * (scale back to 1, so text keeps its size and only the line breaks move) as ONE undoable step.
 */
export async function reflowMarkdownBoxes(api, targets) {
  for (const { element, width } of targets) {
    const data = normalizeMarkdownBoxData(element.customData?.[MARKDOWN_BOX_DATA_KEY]);
    const current = api.getSceneElements().find((candidate) => candidate.id === element.id);
    if (!current) continue;
    await updateMarkdownBox(api, element.id, { ...data, width, box: undefined }, { select: false, scale: 1 });
  }
}

/** Hide / show a box while its DOM editor is open (never part of undo history). */
export function setMarkdownBoxOpacity(api, id, opacity) {
  api.updateScene({
    elements: mapElement(api, id, (element) => ({ ...element, opacity, version: (Number(element.version) || 0) + 1, versionNonce: nonce() })),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/** Put a box back exactly as it was before editing started (not undoable). */
export function restoreMarkdownBox(api, original) {
  api.updateScene({
    elements: mapElement(api, original.id, (element) => ({ ...element, opacity: original.opacity, version: (Number(element.version) || 0) + 1, versionNonce: nonce() })),
    captureUpdate: CaptureUpdateAction.NEVER,
  });
}

/**
 * Re-skin every box painted for the other theme. Keeps each box's position and (possibly user-resized) scale;
 * not undoable. Resolves to how many boxes changed.
 */
export async function rethemeMarkdownBoxes(api, theme) {
  const target = theme === "dark" ? "dark" : "light";
  const stale = findMarkdownBoxes(api.getSceneElements()).filter((element) => normalizeMarkdownBoxData(element.customData[MARKDOWN_BOX_DATA_KEY]).theme !== target);
  let changed = 0;
  for (const element of stale) {
    const data = normalizeMarkdownBoxData(element.customData[MARKDOWN_BOX_DATA_KEY]);
    const scale = data.box?.width > 0 ? element.width / data.box.width : 1;
    const asset = await prepareMarkdownBoxAsset(api, { ...data, theme: target });
    api.updateScene({
      elements: api.getSceneElementsIncludingDeleted().map((candidate) => (candidate.id !== element.id ? candidate : {
        ...candidate,
        width: asset.width * scale,
        height: asset.height * scale,
        fileId: asset.fileId,
        customData: { ...candidate.customData, [MARKDOWN_BOX_DATA_KEY]: asset.data },
        version: (Number(candidate.version) || 0) + 1,
        versionNonce: nonce(),
        updated: Date.now(),
      })),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    changed += 1;
  }
  return changed;
}

export { isMarkdownBoxElement };

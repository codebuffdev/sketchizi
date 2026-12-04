// Excalidraw CaptureUpdateAction.IMMEDIATELY is the stable string contract.
const CAPTURE_UPDATE_IMMEDIATELY = "IMMEDIATELY";
import { contentFileId, putCachedFiles } from "../../workspace/binaryFileCache.js";
import { isIconImageElement } from "./iconClassifier.js";
import { applyStyleToDataURL } from "./iconStyleService.js";
import { DEFAULT_ICON_STYLE, normalizeIconStyle } from "./iconStylePresets.js";
import { getOriginalIconFileId, normalizeIconCustomData } from "./iconStylePersistence.js";
const nextVersion = (element, now) => ({ version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: now });
export async function applyIconStyleToSelection({ api, elements = [], style = DEFAULT_ICON_STYLE } = {}) {
  if (!api) return { updated: 0, skipped: elements.length, reason: "Editor is not ready." };
  const targets = elements.filter(isIconImageElement);
  if (!targets.length) return { updated: 0, skipped: 0, reason: "No supported icon images are selected." };
  const normalizedStyle = normalizeIconStyle(style);
  const scene = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
  const targetIds = new Set(targets.map((element) => element.id)), files = api.getFiles?.() || {};
  const additions = new Map(), replacements = new Map(), skipped = [];
  for (const element of targets) {
    const originalFileId = getOriginalIconFileId(element), originalFile = files[originalFileId] || files[element.fileId];
    if (!originalFile?.dataURL) { skipped.push({ id: element.id, reason: "Original icon artwork is unavailable." }); continue; }
    let fileId = originalFileId;
    if (normalizedStyle.mode !== "original") {
      const result = await applyStyleToDataURL(originalFile.dataURL, originalFile, normalizedStyle);
      if (!result.ok || !result.dataURL) { skipped.push({ id: element.id, reason: result.reason || "Icon style is unsupported." }); continue; }
      fileId = contentFileId("icon-style", result.dataURL);
      if (!files[fileId]) additions.set(fileId, { id: fileId, dataURL: result.dataURL, mimeType: originalFile.mimeType || (result.dataURL.startsWith("data:image/svg+xml") ? "image/svg+xml" : "image/png"), created: Date.now(), lastRetrieved: Date.now() });
    }
    const mime = String(originalFile.mimeType || "").toLowerCase();
    const format = mime.includes("svg") || originalFile.dataURL.startsWith("data:image/svg+xml") ? "svg"
      : mime.includes("png") || originalFile.dataURL.startsWith("data:image/png") ? "png"
        : mime.includes("jpeg") || mime.includes("jpg") || originalFile.dataURL.startsWith("data:image/jpeg") ? "jpeg" : "raster";
    replacements.set(element.id, {
      fileId,
      customData: normalizeIconCustomData({ ...element, customData: { ...(element.customData || {}), iconMetadata: { ...(element.customData?.iconMetadata || {}), originalFileId, format }, iconStyle: normalizedStyle } }, originalFileId),
      opacity: normalizedStyle.opacity,
    });
  }
  if (!replacements.size) return { updated: 0, skipped: skipped.length, skippedItems: skipped };
  const addedFiles = Object.fromEntries(additions);
  if (Object.keys(addedFiles).length) { api.addFiles?.(Object.values(addedFiles)); putCachedFiles(addedFiles).catch(() => {}); }
  const now = Date.now();
  const nextElements = scene.map((element) => {
    if (!targetIds.has(element.id) || !replacements.has(element.id)) return element;
    const replacement = replacements.get(element.id);
    return { ...element, fileId: replacement.fileId, status: "saved", opacity: replacement.opacity, customData: replacement.customData, ...nextVersion(element, now) };
  });
  api.updateScene({ elements: nextElements, captureUpdate: CAPTURE_UPDATE_IMMEDIATELY });
  return { updated: replacements.size, skipped: skipped.length, skippedItems: skipped };
}
export function restoreIconOriginal({ api, elements = [] } = {}) {
  return applyIconStyleToSelection({ api, elements, style: { ...DEFAULT_ICON_STYLE, mode: "original" } });
}

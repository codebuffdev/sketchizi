// Bridges the styling engine and the Excalidraw scene.
//
//   resolveIconTargets()      selection -> styleable targets (Essential-category icons only)
//   planIconStyleUpdate()     pure-ish: decides new elements + new files; never mutates anything
//   commitIconStylePlan()     registers files through the existing cache, then ONE scene update
//
// Rules enforced here:
//   * original artwork is immutable: styled output is always derived from it and
//     stored under a NEW content-derived file id; existing files are never overwritten;
//   * only the targeted elements change (fileId, opacity, customData.iconStyle/iconOriginal);
//   * undo/redo, persistence, copy/paste and export keep working because the result is a
//     plain element + file pair in the normal Excalidraw registry.

import { getIconTargetKind } from "./iconClassifier.js";
import {
  captureOriginalImage, captureOriginalNative, originalToFileData, readIconStyle, readOriginalArtwork, withStyleData,
} from "./iconStylePersistence.js";
import { styleArtwork, styledFileId } from "./iconStyleService.js";
import { DEFAULT_ICON_STYLE, isDefaultIconStyle, normalizeIconStyle, withModeDefaults } from "./iconStylePresets.js";
import { resolveIconSource } from "./iconSourceRegistry.js";
import { commitStyleScene } from "../../canvas/styleOnlyUpdate.js";
import { putCachedFiles } from "../../workspace/binaryFileCache.js";
import { CUSTOM_KEY, metaPatch } from "../../system-design/sceneModel.js";

/**
 * Selection -> [{ kind: "image", element }] for the ELIGIBLE elements only.
 *
 * Eligibility is category-based (see iconClassifier.getIconTargetKind): only Essential-library
 * icon images qualify. AWS / Kubernetes / Networking icons and cards, UML / Mind Map / System
 * Design primitives, imported images, ordinary shapes and text are never targets.
 *
 * Mixed selections: the Essential members are returned and styled; every other member is ignored
 * and left byte-for-byte untouched. A selection with no Essential member has no targets, so Icon
 * Appearance is not offered. `sceneElements` is accepted for API compatibility.
 */
export function resolveIconTargets(selectedElements = [], _sceneElements = []) {
  const picked = new Map();
  for (const element of selectedElements) {
    if (!element || element.isDeleted) continue;
    const kind = getIconTargetKind(element);
    if (kind) picked.set(element.id, { kind, element });
  }
  return [...picked.values()];
}

/** Style shown for a target. element.opacity is the single source of truth for opacity. */
export function readTargetStyle(target) {
  const { kind, element } = target;
  if (kind === "system-design-node") {
    const style = normalizeIconStyle(element.customData?.[CUSTOM_KEY]?.meta?.iconStyle);
    return style;
  }
  const style = readIconStyle(element.customData);
  return { ...style, opacity: Number.isFinite(element.opacity) ? Math.round(element.opacity) : style.opacity };
}

/** One shared style for a multi-selection: the first target's, which the next apply then spreads to all. */
export function getSharedIconStyle(targets) {
  return targets.length ? readTargetStyle(targets[0]) : { ...DEFAULT_ICON_STYLE };
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isTransparent = (color) => !color || String(color).toLowerCase() === "transparent";

/** Native shape mapping (locked): Duotone primary = fill, secondary = stroke. */
export function nativeShapeColors(original, style) {
  const stroke = original.strokeColor;
  const background = original.backgroundColor;
  if (style.mode === "monochrome") {
    const followsStroke = !isTransparent(background) && String(background).toLowerCase() === String(stroke).toLowerCase();
    return { strokeColor: style.primaryColor, backgroundColor: followsStroke ? style.primaryColor : background };
  }
  if (style.mode === "duotone") {
    return { strokeColor: style.secondaryColor, backgroundColor: isTransparent(background) ? background : style.primaryColor };
  }
  return { strokeColor: stroke, backgroundColor: background };
}

function legacyMetadata(customData, format) {
  if (customData.iconMetadata) return {};
  return { iconMetadata: { schemaVersion: 1, source: resolveIconSource(customData) || "other", iconId: customData.iconId ?? null, format } };
}

/**
 * Plans a style update. Pure with respect to the scene and registry: it returns what to do.
 * `style` is a style, or (target) => style | null for changes that keep what differs between the icons (null: skip it).
 * Resolves { changed, replacements: Map(id -> element), files: [BinaryFileData], results: [...] }.
 */
export async function planIconStyleUpdate({ targets, files = {}, style, now = Date.now(), random = Math.random, io } = {}) {
  // Set for each target below: `style` is one style for all, or a function that gives each icon its own.
  let next; let isReset;
  const replacements = new Map();
  const baseVersions = new Map();
  const newFiles = new Map();
  const results = [];

  const bump = (element, patch) => ({
    ...element, ...patch,
    version: (Number(element.version) || 0) + 1,
    versionNonce: Math.floor(random() * 2147483647),
    updated: now,
  });
  const registered = () => ({ ...files, ...Object.fromEntries(newFiles) });
  const stage = (element, patch, extra = {}) => {
    replacements.set(element.id, bump(element, patch));
    baseVersions.set(element.id, element.version);
    results.push({ id: element.id, ok: true, changed: true, ...extra });
  };

  for (const target of targets) {
    const element = target.element;
    // Defence in depth: the category rule is enforced here too, so no caller can restyle an excluded element.
    if (target.kind !== "image" || getIconTargetKind(element) !== "image") {
      results.push({ id: element?.id, ok: true, changed: false, skipped: "not-essential" });
      continue;
    }
    const wanted = typeof style === "function" ? style(target) : style;
    if (!wanted) continue;
    next = withModeDefaults(normalizeIconStyle(wanted));
    isReset = isDefaultIconStyle(next);
    try {
      if (target.kind === "image") await planImage(element);
      else if (target.kind === "native") planNative(element);
      else if (target.kind === "system-design-node") planSystemDesign(element);
    } catch {
      results.push({ id: element.id, ok: false, changed: false, code: "error", reason: "The icon couldn't be styled; it was left unchanged." });
    }
  }

  async function planImage(element) {
    const data = element.customData || {};
    const current = readIconStyle(data);
    let original = readOriginalArtwork(data);
    const opacityChanged = (element.opacity ?? 100) !== next.opacity;

    if (isReset) {
      if (!original) {
        if (opacityChanged) stage(element, { opacity: next.opacity, customData: withStyleData({ ...data, ...legacyMetadata(data, "svg") }, DEFAULT_ICON_STYLE, null) });
        else results.push({ id: element.id, ok: true, changed: false });
        return;
      }
      const restoreFile = files[original.fileId] ? null : originalToFileData(original, now);
      if (restoreFile) newFiles.set(restoreFile.id, restoreFile);
      stage(element, { fileId: original.fileId, status: "saved", opacity: 100, customData: withStyleData(data, DEFAULT_ICON_STYLE, null) });
      return;
    }

    if (!original) {
      if (current.mode !== "original") {
        results.push({ id: element.id, ok: false, changed: false, code: "original-missing", reason: "The original artwork is no longer available for this icon." });
        return;
      }
      original = captureOriginalImage({ fileId: element.fileId, file: files[element.fileId], opacity: element.opacity ?? 100 });
    }

    if (next.mode === "original") {
      // Opacity-only (or back to original artwork).
      if (original && element.fileId !== original.fileId) {
        const restoreFile = files[original.fileId] ? null : originalToFileData(original, now);
        if (restoreFile) newFiles.set(restoreFile.id, restoreFile);
      }
      const fileId = original && readOriginalArtwork(data) ? original.fileId : element.fileId;
      const nextData = withStyleData({ ...data, ...legacyMetadata(data, original?.format === "raster" ? "png" : "svg") }, { ...DEFAULT_ICON_STYLE, opacity: next.opacity }, null);
      if (fileId === element.fileId && !opacityChanged && sameJson(nextData.iconStyle, data.iconStyle) && !data.iconOriginal) { results.push({ id: element.id, ok: true, changed: false }); return; }
      stage(element, { fileId, status: "saved", opacity: next.opacity, customData: nextData });
      return;
    }

    if (!original) {
      // Can't embed the original (too large / missing): opacity still works, recolouring is refused.
      const reason = "This image is too large to recolour safely; only opacity is available.";
      if (opacityChanged) stage(element, { opacity: next.opacity, customData: withStyleData(data, { ...current, opacity: next.opacity }, null) }, { ok: false, code: "unsupported", reason });
      else results.push({ id: element.id, ok: false, changed: false, code: "unsupported", reason });
      return;
    }

    const styled = await styleArtwork(original, next, io);
    if (!styled.ok) {
      // Fail safe: artwork and mode stay exactly as they were; only opacity may apply.
      const failure = { code: styled.code, reason: styled.reason };
      if (opacityChanged) {
        const keepOriginal = readOriginalArtwork(data) ? readOriginalArtwork(data) : null;
        replacements.set(element.id, bump(element, { opacity: next.opacity, customData: withStyleData(data, { ...current, opacity: next.opacity }, keepOriginal) }));
        baseVersions.set(element.id, element.version);
        results.push({ id: element.id, ok: false, changed: true, ...failure });
      } else {
        results.push({ id: element.id, ok: false, changed: false, ...failure });
      }
      return;
    }

    const fileId = await styledFileId(styled.content, styled.dataURL, registered());
    if (!registered()[fileId]) newFiles.set(fileId, { id: fileId, dataURL: styled.dataURL, mimeType: styled.mimeType, created: now, lastRetrieved: now });
    const nextData = withStyleData({ ...data, ...legacyMetadata(data, original.format === "raster" ? "png" : "svg") }, next, original);
    if (fileId === element.fileId && !opacityChanged && sameJson(nextData.iconStyle, data.iconStyle) && sameJson(nextData.iconOriginal, data.iconOriginal)) {
      results.push({ id: element.id, ok: true, changed: false });
      return;
    }
    stage(element, { fileId, status: "saved", opacity: next.opacity, customData: nextData });
  }

  function planNative(element) {
    if (element.type === "text") return; // text is never restyled
    const data = element.customData || {};
    const stored = data.iconOriginal?.format === "native" ? data.iconOriginal : null;
    if (isReset) {
      if (!stored) {
        if ((element.opacity ?? 100) !== 100) stage(element, { opacity: 100 });
        else results.push({ id: element.id, ok: true, changed: false });
        return;
      }
      stage(element, { strokeColor: stored.strokeColor, backgroundColor: stored.backgroundColor, opacity: 100, customData: withStyleData(data, DEFAULT_ICON_STYLE, null) });
      return;
    }
    const original = stored || captureOriginalNative(element);
    const colors = nativeShapeColors(original, next);
    const nextData = withStyleData({ ...data, ...legacyMetadata(data, "native") }, next, next.mode === "original" ? null : original);
    if (next.mode === "original") {
      stage(element, { strokeColor: original.strokeColor, backgroundColor: original.backgroundColor, opacity: next.opacity, customData: nextData });
      return;
    }
    stage(element, { ...colors, opacity: next.opacity, customData: nextData });
  }

  function planSystemDesign(element) {
    const patch = metaPatch(element, { iconStyle: isReset ? null : next });
    stage(element, patch);
  }

  return { changed: replacements.size > 0, replacements, baseVersions, files: [...newFiles.values()], results };
}

/**
 * Registers files through the existing cache mechanism and performs ONE undoable scene update.
 * `others` = { ids: Set, transform(element) } restyles the shapes selected along with the icons in that same step.
 */
export function commitIconStylePlan(api, plan, { captureUpdate, neverCapture, others = null, now = Date.now(), random = Math.random } = {}) {
  if (!api || !(plan?.changed || others?.ids.size)) return { committed: false, skipped: 0 };
  const known = api.getFiles?.() || {};
  const toAdd = plan.files.filter((file) => !known[file.id]);
  if (toAdd.length) api.addFiles?.(toAdd);
  if (plan.files.length) putCachedFiles(Object.fromEntries(plan.files.map((file) => [file.id, file]))).catch(() => {});

  const scene = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
  let skipped = 0;
  const elements = scene.map((element) => {
    const replacement = plan.replacements.get(element.id);
    if (!replacement) {
      if (!others?.ids.has(element.id) || element.isDeleted) return element;
      return { ...others.transform(element), version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(random() * 2147483647), updated: now };
    }
    // Someone (a collaborator, another action) edited it while we were working: don't clobber.
    if (plan.baseVersions.get(element.id) !== element.version) { skipped += 1; return element; }
    return replacement;
  });
  if (skipped === plan.replacements.size && !others?.ids.size) return { committed: false, skipped };
  commitStyleScene(api, { elements, patchKeys: ["customData", "opacity", "strokeColor", "backgroundColor"], captureUpdate, neverCapture });
  return { committed: true, skipped };
}

/** Convenience used by the options bar's hook. */
export async function applyIconStyleToSelection({ api, selectedElements, style, others, io, captureUpdate, neverCapture, now, random }) {
  if (!api) return { committed: false, results: [], targets: 0 };
  const sceneElements = api.getSceneElements?.() || [];
  const targets = resolveIconTargets(selectedElements, sceneElements);
  if (!targets.length) return { committed: false, results: [], targets: 0 };
  const plan = await planIconStyleUpdate({ targets, files: api.getFiles?.() || {}, style, io, now, random });
  const outcome = commitIconStylePlan(api, plan, { captureUpdate, neverCapture, others, now, random });
  return { ...outcome, results: plan.results, targets: targets.length };
}

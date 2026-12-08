import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { applyIconStyleToSelection, getSharedIconStyle, resolveIconTargets } from "./iconCanvasAdapter.js";
import { describeArtwork } from "./iconStyleService.js";
import { captureOriginalImage, readOriginalArtwork } from "./iconStylePersistence.js";
import { normalizeIconStyle } from "./iconStylePresets.js";
import { isSketchIconData } from "./iconSourceRegistry.js";

const capabilityCache = new Map();
const FULL = { monochrome: true, duotone: true, opacity: true };

async function targetCapabilities(target, files) {
  if (target.kind !== "image") return { ...FULL, reason: "" };
  const { element } = target;
  const original = readOriginalArtwork(element.customData) || captureOriginalImage({ fileId: element.fileId, file: files[element.fileId] });
  if (!original) return { monochrome: false, duotone: false, opacity: true, reason: "This image is too large or unavailable to recolour; only opacity is available." };
  const key = `${original.fileId}:${original.format}:${(original.svg || original.dataURL || "").length}`;
  if (!capabilityCache.has(key)) {
    const described = await describeArtwork(original);
    capabilityCache.set(key, { ...described.capabilities, reason: described.reason || "" });
  }
  return capabilityCache.get(key);
}

/** Icon Appearance state for the current selection. `hasTargets` is false for ordinary shapes. */
export function useIconAppearance({ apiRef, selectedElements, canvasRevision }) {
  const api = apiRef?.current;
  const targets = useMemo(
    () => resolveIconTargets(selectedElements || [], api?.getSceneElements?.() || []),
    // canvasRevision changes whenever the scene does, keeping targets and shown values live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedElements, canvasRevision, api],
  );
  const style = useMemo(() => getSharedIconStyle(targets), [targets]);
  const [capabilities, setCapabilities] = useState({ ...FULL, reason: "", partial: false });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const signature = targets.map((t) => `${t.element.id}:${t.element.fileId || ""}`).join("|");
  useEffect(() => {
    let cancelled = false;
    if (!targets.length) return undefined;
    const files = api?.getFiles?.() || {};
    Promise.all(targets.map((t) => targetCapabilities(t, files))).then((list) => {
      if (cancelled) return;
      const mono = list.some((c) => c.monochrome);
      const duo = list.some((c) => c.duotone);
      const blocked = list.find((c) => !c.monochrome);
      setCapabilities({ monochrome: mono, duotone: duo, opacity: true, reason: blocked?.reason || "", partial: mono && list.some((c) => !c.monochrome) });
    }).catch(() => { if (!cancelled) setCapabilities({ monochrome: false, duotone: false, opacity: true, reason: "This icon can't be analysed; only opacity is available.", partial: false }); });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const apply = useCallback(async (patch) => {
    const live = apiRef?.current;
    if (!live || busyRef.current || !targets.length) return;
    busyRef.current = true; setBusy(true);
    try {
      const next = normalizeIconStyle({ ...style, ...patch });
      const outcome = await applyIconStyleToSelection({
        api: live, selectedElements, style: next,
        captureUpdate: CaptureUpdateAction.IMMEDIATELY, neverCapture: CaptureUpdateAction.NEVER,
      });
      const failed = outcome.results.filter((r) => !r.ok);
      if (failed.length) setMessage(`${failed.length} of ${outcome.results.length} icon${outcome.results.length === 1 ? "" : "s"} kept original artwork: ${failed[0].reason}`);
      else setMessage("");
    } finally { busyRef.current = false; setBusy(false); }
  }, [apiRef, targets, style, selectedElements]);

  const reset = useCallback(() => apply({ mode: "original", primaryColor: null, secondaryColor: null, opacity: 100 }), [apply]);

  // Stroke weight is offered when any target is a Sketch icon; the badge names the library of the selection.
  const sketchTargets = targets.filter((t) => isSketchIconData(t.element.customData)).length;
  const supportsStrokeWidth = sketchTargets > 0;
  const librarySource = sketchTargets === 0 ? "Essential" : sketchTargets === targets.length ? "Sketch" : "Essential + Sketch";

  const ignoredCount = Math.max(0, (selectedElements || []).filter((e) => e && !e.isDeleted).length - targets.length);
  return { hasTargets: targets.length > 0, supportsStrokeWidth, librarySource, targetCount: targets.length, ignoredCount, targetElements: targets.map((t) => t.element), style, capabilities, message, busy, apply, reset };
}

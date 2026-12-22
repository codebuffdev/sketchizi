import { useEffect, useRef } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { charsFor, elementWithChars, textOf, toggleChecklistItem } from "../../features/canvas/richText/charModel.js";
import { hitCheckbox, needsRichPaint } from "../../features/canvas/richText/layout.js";
import { measureFor, paintRichText } from "../../features/canvas/richText/paint.js";

const DARK_FILTER = "invert(93%) hue-rotate(180deg)";

/**
 * Paints formatted text (bold, strike, code pills, badge fill, callouts, checkboxes, recolored runs) on a canvas laid
 * over Excalidraw, and makes checklist boxes clickable. Draws nothing for plain text, and nothing for the node that is
 * open in the editor (the editor draws its own formatting).
 */
export default function RichTextOverlay({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true }) {
  const canvasRef = useRef(null);
  const paintRef = useRef(() => {});
  // With no formatted text in the scene and nothing left on the canvas, a frame needs no layout read and no clear.
  const paintedRef = useRef(false);

  paintRef.current = () => {
    const canvas = canvasRef.current;
    const api = apiRef?.current;
    const root = canvasRootRef?.current;
    if (!canvas || !api || !root) return;
    const elements = api.getSceneElements?.() || [];
    const hasRichText = elements.some(needsRichPaint);
    if (!hasRichText && !paintedRef.current) return;
    const ctx = canvas.getContext("2d");
    const viewport = root.querySelector(".excalidraw") || root;
    const rect = viewport.getBoundingClientRect();
    const rootRect = root.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.style.left = `${rect.left - rootRect.left}px`;
    canvas.style.top = `${rect.top - rootRect.top}px`;
    canvas.style.width = `${rect.width}px`;
    canvas.style.height = `${rect.height}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    paintedRef.current = hasRichText;
    if (!hasRichText) return;
    const appState = api.getAppState?.() || {};
    const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
    ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, dpr * zoom * (Number(appState.scrollX) || 0), dpr * zoom * (Number(appState.scrollY) || 0));
    paintRichText(ctx, elements, { skipId: appState.editingTextElement?.id ?? null, background: appState.viewBackgroundColor || null });
    canvas.style.filter = appState.theme === "dark" ? DARK_FILTER : "none";
  };

  useEffect(() => {
    let frame = 0;
    const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paintRef.current(); }); };
    const events = ["pointermove", "pointerup", "wheel", "keydown", "keyup", "resize", "sketchizi:rich-changed"];
    events.forEach((name) => window.addEventListener(name, schedule, { passive: true }));
    schedule();
    return () => { if (frame) cancelAnimationFrame(frame); events.forEach((name) => window.removeEventListener(name, schedule)); };
  }, []);
  useEffect(() => { paintRef.current(); }, [canvasRevision]);

  // Clicking a checklist box ticks it. Runs in the capture phase so Excalidraw never sees the press (no selection, no drag).
  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root || !canEdit) return undefined;
    const onPointerDown = (event) => {
      if (event.button !== 0 || event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) return;
      if (!(event.target instanceof HTMLCanvasElement)) return;
      const api = apiRef?.current;
      const appState = api?.getAppState?.();
      if (!appState || appState.editingTextElement || (appState.activeTool?.type && appState.activeTool.type !== "selection")) return;
      const viewport = root.querySelector(".excalidraw") || root;
      const rect = viewport.getBoundingClientRect();
      const zoom = Number(appState.zoom?.value ?? appState.zoom) || 1;
      const sx = (event.clientX - rect.left) / zoom - (Number(appState.scrollX) || 0);
      const sy = (event.clientY - rect.top) / zoom - (Number(appState.scrollY) || 0);
      const elements = api.getSceneElements?.() || [];
      for (let i = elements.length - 1; i >= 0; i--) {
        const element = elements[i];
        if (!needsRichPaint(element) || element.locked) continue;
        const hit = hitCheckbox(element, measureFor(element), sx, sy);
        if (!hit) continue;
        const text = textOf(element);
        const result = toggleChecklistItem(text, charsFor(element, text), hit.originalLine);
        if (!result) return;
        event.preventDefault();
        event.stopPropagation();
        const next = { ...elementWithChars(element, result.chars, text), version: (Number(element.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() };
        api.updateScene({ elements: api.getSceneElementsIncludingDeleted().map((item) => (item.id === element.id ? next : item)), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
        return;
      }
    };
    root.addEventListener("pointerdown", onPointerDown, true);
    return () => root.removeEventListener("pointerdown", onPointerDown, true);
  }, [apiRef, canvasRootRef, canEdit]);

  return <canvas ref={canvasRef} className="sketchizi-grid-fill-layer sketchizi-rich-text-layer" aria-hidden="true" />;
}

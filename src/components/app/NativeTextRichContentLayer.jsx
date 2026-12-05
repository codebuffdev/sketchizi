import { useEffect, useMemo, useState } from "react";
import { FONT_CSS_FAMILY } from "../../features/canvas/textRuns.js";
import { NATIVE_RICH_TEXT_HTML_KEY, NATIVE_RICH_TEXT_COLOR_KEY, sanitizeNativeRichTextHtml } from "../../features/canvas/nativeRichTextHtml.js";
import "./native-rich-text.css";

export default function NativeRichTextDisplayLayer({ apiRef, canvasRootRef, canvasRevision = 0, isDarkTheme = false }) {
  const [revision, setTick] = useState(0);

  useEffect(() => {
    const root = canvasRootRef?.current;
    if (!root) return undefined;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; setTick((value) => (value + 1) % 1000); });
    };
    const unsubscribe = apiRef?.current?.onChange?.(schedule);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    observer?.observe(root);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("wheel", schedule, { passive: true });
    window.addEventListener("pointermove", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (typeof unsubscribe === "function") unsubscribe();
      observer?.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("wheel", schedule);
      window.removeEventListener("pointermove", schedule);
    };
  }, [apiRef, canvasRootRef]);

  const items = useMemo(() => {
    const api = apiRef?.current;
    const root = canvasRootRef?.current;
    if (!api || !root) return [];
    const appState = api.getAppState?.() || {};
    const editingId = appState.editingTextElement?.id || null;
    const zoom = Math.max(0.01, Number(appState.zoom?.value ?? appState.zoom) || 1);
    const viewport = root.querySelector(".excalidraw") || root;
    const rootRect = root.getBoundingClientRect();
    const viewportRect = viewport.getBoundingClientRect();
    const offsetX = viewportRect.left - rootRect.left;
    const offsetY = viewportRect.top - rootRect.top;
    const sceneToViewport = api.sceneCoordsToViewportCoords;
    return (api.getSceneElements?.() || []).flatMap((element) => {
      const html = element?.customData?.[NATIVE_RICH_TEXT_HTML_KEY];
      if (element?.type !== "text" || element.isDeleted || !html || element.id === editingId) return [];
      let point;
      if (typeof sceneToViewport === "function") {
        point = sceneToViewport({ sceneX: element.x, sceneY: element.y });
      } else {
        point = {
          x: (Number(element.x) + (Number(appState.scrollX) || 0)) * zoom,
          y: (Number(element.y) + (Number(appState.scrollY) || 0)) * zoom,
        };
      }
      const fontSize = (Number(element.fontSize) || 20) * zoom;
      const width = Math.max(1, (Number(element.width) || 1) * zoom);
      const height = Math.max(1, (Number(element.height) || fontSize * 1.25) * zoom);
      return [{
        id: element.id,
        html: sanitizeNativeRichTextHtml(html),
        style: {
          left: point.x + offsetX,
          top: point.y + offsetY,
          width,
          height,
          fontSize,
          lineHeight: Number(element.lineHeight) || 1.25,
          fontFamily: FONT_CSS_FAMILY[element.fontFamily] || "Virgil, cursive",
          textAlign: element.textAlign || "left",
          opacity: Math.max(0, Math.min(100, Number(element.opacity ?? 100))) / 100,
          color: element.customData?.[NATIVE_RICH_TEXT_COLOR_KEY] || "#1e1e1e",
          transform: Number(element.angle) ? `rotate(${Number(element.angle)}rad)` : "none",
        },
      }];
    });
  }, [apiRef, canvasRootRef, canvasRevision, isDarkTheme, revision]);

  if (!items.length) return null;
  return <div className={`sketchizi-native-rich-text-layer${isDarkTheme ? " is-dark" : " is-light"}`} aria-hidden="true">
    {items.map((item) => <div key={item.id} className="sketchizi-native-rich-text-content" style={item.style} dangerouslySetInnerHTML={{ __html: item.html }} />)}
  </div>;
}

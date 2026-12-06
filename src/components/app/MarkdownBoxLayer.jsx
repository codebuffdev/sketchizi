import { useCallback, useEffect, useRef, useState } from "react";
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import MarkdownBoxEditor from "./MarkdownBoxEditor.jsx";
import { MARKDOWN_BOX_TOOL_ID, STICKY_NOTE_TOOL_ID, findMarkdownBoxes, getMarkdownBoxGeometry, hitTestMarkdownBox, readMarkdownBox, markdownStyleFields, reflowTargets, snapshotBoxWidths } from "../../features/canvas/markdownBox/markdownBoxModel.js";
import { insertMarkdownBox, reflowMarkdownBoxes, restoreMarkdownBox, rethemeMarkdownBoxes, setMarkdownBoxOpacity, updateMarkdownBox } from "../../features/canvas/markdownBox/markdownBoxScene.js";
import { MD_METRICS, STICKY_METRICS } from "../../features/canvas/markdownBox/markdownBoxTheme.js";
import { isDefaultBoxStyle, normalizeBoxStyle, sameBoxStyle } from "../../features/canvas/markdownBox/markdownBoxStyle.js";
import { isTypingTarget } from "../../features/canvas/codeBlock/codeBlockShortcut.js";
import "../../styles/markdown-box.css";

/**
 * Markdown Text Box tool (dock: Text > Markdown Text Box). Click the canvas to place a box and type; double-click
 * a box, or press Enter on a selected one, to edit it again. Committed boxes are canvas image elements (see
 * markdownBoxScene.js); this layer only owns the transient DOM editor.
 */
export default function MarkdownBoxLayer({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true, viewModeEnabled = false, canvasTheme = "light", sceneKey = null }) {
  const layerRef = useRef(null);
  const [toolActive, setToolActive] = useState(false);
  const [session, setSession] = useState(null);
  const toolActiveRef = useRef(false);
  // Which variant the armed tool creates: "markdown" (Markdown Text Box) or "sticky" (Sticky Note).
  const toolVariantRef = useRef("markdown");
  const swallowGestureRef = useRef(false);
  const sessionRef = useRef(null);
  // New boxes start with the style the person used last, so a set of notes stays consistent.
  const lastStyleRef = useRef(null);
  const interactive = canEdit && !viewModeEnabled;
  const themeRef = useRef(canvasTheme);
  themeRef.current = canvasTheme;
  sessionRef.current = session;
  toolActiveRef.current = toolActive;

  const deactivateTool = useCallback(({ notify = true } = {}) => {
    if (!toolActiveRef.current) return;
    toolActiveRef.current = false;
    setToolActive(false);
    if (notify) window.dispatchEvent(new CustomEvent("sketchizi:clear-custom-tool", { detail: { tool: toolVariantRef.current === "sticky" ? STICKY_NOTE_TOOL_ID : MARKDOWN_BOX_TOOL_ID } }));
  }, []);

  /* ------------------------------------------------------------ editor sessions */
  const openNew = useCallback((point) => {
    const sticky = toolVariantRef.current === "sticky";
    // A sticky owns its surface, so it neither inherits nor records the Markdown box style.
    setSession({ id: null, x: point.x, y: point.y, scale: 1, original: null, data: { source: "", width: sticky ? STICKY_METRICS.defaultWidth : MD_METRICS.defaultWidth, theme: themeRef.current, ...(sticky ? { variant: "sticky", stickyColor: "amber" } : lastStyleRef.current ? { style: lastStyleRef.current } : {}) } });
  }, []);

  const openEdit = useCallback((element) => {
    const api = apiRef.current;
    const data = readMarkdownBox(element);
    if (!api || !data) return;
    const original = { id: element.id, opacity: element.opacity ?? 100 };
    api.updateScene({ appState: { selectedElementIds: {} }, captureUpdate: "NEVER" });
    setMarkdownBoxOpacity(api, element.id, 0);
    const { scale } = getMarkdownBoxGeometry(element, data);
    setSession({ id: element.id, x: element.x, y: element.y, scale, original, data: { ...data, theme: themeRef.current } });
  }, [apiRef]);

  // Rendering is async (Mermaid), so the editor stays on screen, read-only, until the bitmap lands.
  const handleCommit = useCallback(async (next) => {
    const current = sessionRef.current;
    const api = apiRef.current;
    if (!current || !api) { setSession(null); return null; }
    const { inset = 0, ...content } = next;
    const data = { ...content, theme: themeRef.current };
    if (data.variant !== "sticky" && (!isDefaultBoxStyle(data.style) || lastStyleRef.current)) lastStyleRef.current = isDefaultBoxStyle(data.style) ? null : normalizeBoxStyle(data.style);
    let committedId = null;
    try {
      if (current.id === null) {
        // Empty new card/note: nothing is created (no ghost element, no history entry).
        if (data.source.trim()) committedId = (await insertMarkdownBox(api, { x: current.x, y: current.y + inset, ...data })).id;
      } else {
        committedId = current.id;
        // Put the original back first (not undoable) so one Undo returns to the pre-edit box.
        restoreMarkdownBox(api, current.original);
        const before = current.data;
        const changed = before.source !== data.source || before.width !== data.width || before.theme !== data.theme || !sameBoxStyle(before.style, data.style)
          || JSON.stringify(markdownStyleFields(before)) !== JSON.stringify(markdownStyleFields(data));
        if (changed) await updateMarkdownBox(api, current.id, data, { scale: current.scale });
        else api.updateScene({ appState: { selectedElementIds: { [current.id]: true } }, captureUpdate: "NEVER" });
      }
    } catch (error) {
      console.error("[markdown-box] commit failed", error);
      if (current.id && current.original) { try { restoreMarkdownBox(api, current.original); } catch { /* scene gone */ } }
    } finally {
      setSession(null);
    }
    return committedId;
  }, [apiRef]);

  // A tab switch / unmount while editing must not leave the box hidden.
  useEffect(() => () => {
    const current = sessionRef.current;
    const api = apiRef.current;
    if (current?.id && current.original && api) { try { restoreMarkdownBox(api, current.original); } catch { /* scene already gone */ } }
  }, [apiRef]);

  /* ------------------------------------------------------------ tool activation (dock click) */
  useEffect(() => {
    const onActivate = (event) => {
      const tool = String(event.detail?.tool || "").toLowerCase();
      if (tool === MARKDOWN_BOX_TOOL_ID || tool === STICKY_NOTE_TOOL_ID) {
        if (!interactive) return;
        toolVariantRef.current = tool === STICKY_NOTE_TOOL_ID ? "sticky" : "markdown";
        apiRef.current?.setActiveTool?.({ type: "selection" });
        setToolActive(true);
      } else if (toolActiveRef.current) {
        setToolActive(false);
      }
    };
    const onClear = (event) => {
      const cleared = String(event.detail?.tool || "").toLowerCase();
      if (cleared === MARKDOWN_BOX_TOOL_ID || cleared === STICKY_NOTE_TOOL_ID) return;
      setToolActive(false);
    };
    window.addEventListener("sketchizi:activate-tool", onActivate);
    window.addEventListener("sketchizi:clear-custom-tool", onClear);
    return () => {
      window.removeEventListener("sketchizi:activate-tool", onActivate);
      window.removeEventListener("sketchizi:clear-custom-tool", onClear);
    };
  }, [apiRef, interactive]);

  // Picking any native Excalidraw tool ends the Markdown tool.
  useEffect(() => {
    if (!toolActive) return;
    const type = apiRef.current?.getAppState?.()?.activeTool?.type;
    if (type && type !== "selection") deactivateTool();
  }, [canvasRevision, toolActive, apiRef, deactivateTool]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    root.classList.toggle("sketchizi-markdown-tool-active", toolActive);
    return () => root.classList.remove("sketchizi-markdown-tool-active");
  }, [toolActive, canvasRootRef]);

  /* ------------------------------------------------------------ keyboard: Esc, Enter-to-edit */
  useEffect(() => {
    const onKeyDown = (event) => {
      if (!interactive || sessionRef.current || isTypingTarget(event.target)) return;
      if (event.key === "Escape" && toolActiveRef.current) {
        event.preventDefault();
        event.stopPropagation();
        deactivateTool();
        return;
      }
      if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const api = apiRef.current;
        const selectedIds = Object.entries(api?.getAppState?.()?.selectedElementIds || {}).filter(([, on]) => on).map(([id]) => id);
        if (selectedIds.length !== 1) return;
        const element = findMarkdownBoxes(api.getSceneElements()).find((candidate) => candidate.id === selectedIds[0]);
        if (!element) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        openEdit(element);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [apiRef, interactive, deactivateTool, openEdit]);

  /* ------------------------------------------------------------ canvas pointer: place / edit */
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    const isCanvasTarget = (target) => target instanceof HTMLCanvasElement && root.contains(target);
    const toScene = (event) => {
      const appState = apiRef.current?.getAppState?.();
      return appState ? viewportCoordsToSceneCoords({ clientX: event.clientX, clientY: event.clientY }, appState) : null;
    };

    // While the tool is armed, swallow the whole click gesture so Excalidraw never sees it; the gesture that
    // placed a box is swallowed to its final click, otherwise it would steal focus from the new editor.
    let gestureTimer = 0;
    const endGesture = () => { swallowGestureRef.current = false; window.clearTimeout(gestureTimer); };
    const swallow = (event) => {
      if (!(toolActiveRef.current || swallowGestureRef.current) || !interactive || event.button > 0 || !isCanvasTarget(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      if (event.type === "click") endGesture();
    };
    const onPointerDown = (event) => {
      if (!toolActiveRef.current || !interactive || event.button > 0 || !isCanvasTarget(event.target)) return;
      swallow(event);
      const point = toScene(event);
      if (!point) return;
      swallowGestureRef.current = true;
      window.clearTimeout(gestureTimer);
      gestureTimer = window.setTimeout(endGesture, 1200); // safety net if no click follows
      deactivateTool();
      openNew(point);
    };
    const onDoubleClick = (event) => {
      if (!interactive || !isCanvasTarget(event.target)) return;
      const point = toScene(event);
      const element = point && hitTestMarkdownBox(apiRef.current?.getSceneElements?.(), point);
      if (!element) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
      openEdit(element);
    };

    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click"]) {
      root.addEventListener(type, type === "pointerdown" ? onPointerDown : swallow, true);
    }
    root.addEventListener("dblclick", onDoubleClick, true);
    return () => {
      for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click"]) {
        root.removeEventListener(type, type === "pointerdown" ? onPointerDown : swallow, true);
      }
      root.removeEventListener("dblclick", onDoubleClick, true);
      window.clearTimeout(gestureTimer);
    };
  }, [apiRef, canvasRootRef, interactive, deactivateTool, openNew, openEdit]);

  /* ------------------------------------------------------------ resize: re-wrap text at the new width */
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !interactive) return undefined;
    let before = null;
    let timer = 0;
    const onDown = (event) => {
      if (event.button > 0 || sessionRef.current) return;
      before = snapshotBoxWidths(apiRef.current?.getSceneElements?.());
    };
    const onUp = () => {
      const snapshot = before;
      before = null;
      if (!snapshot || !snapshot.size) return;
      window.clearTimeout(timer);
      // Excalidraw commits the resized element right after pointerup; look once it has settled.
      timer = window.setTimeout(() => {
        const api = apiRef.current;
        if (!api || sessionRef.current) return;
        const targets = reflowTargets(snapshot, api.getSceneElements());
        if (targets.length) reflowMarkdownBoxes(api, targets).catch((error) => console.error("[markdown-box] reflow failed", error));
      }, 80);
    };
    root.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    return () => {
      root.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.clearTimeout(timer);
    };
  }, [apiRef, canvasRootRef, interactive]);

  /* ------------------------------------------------------------ theme: repaint boxes for the current mode */
  useEffect(() => {
    const api = apiRef.current;
    if (!api?.getSceneElements) return undefined;
    let cancelled = false;
    // Defer past Excalidraw's own theme/scene update cycle.
    const frame = requestAnimationFrame(() => {
      if (cancelled || sessionRef.current) return;
      rethemeMarkdownBoxes(api, canvasTheme).catch(() => { /* scene not ready yet */ });
    });
    return () => { cancelled = true; cancelAnimationFrame(frame); };
  }, [apiRef, canvasTheme, sceneKey, canvasRevision > 0]);

  /* ------------------------------------------------------------ render */
  const api = apiRef.current;
  const appState = api?.getAppState?.();
  const layerRect = layerRef.current?.getBoundingClientRect();
  const zoom = Number(appState?.zoom?.value ?? appState?.zoom) || 1;

  let editor = null;
  if (session && appState && layerRect) {
    const client = sceneCoordsToViewportCoords({ sceneX: session.x, sceneY: session.y }, appState);
    editor = (
      <MarkdownBoxEditor
        key={session.id ?? "new"}
        session={session}
        left={client.x - layerRect.left}
        top={client.y - layerRect.top}
        zoom={zoom * (session.scale || 1)}
        theme={canvasTheme}
        onCommit={handleCommit}
      />
    );
  }

  return (
    <div ref={layerRef} className="sk-md-layer" data-active={toolActive ? "true" : "false"}>
      {editor}
    </div>
  );
}

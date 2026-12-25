import { memo, useCallback, useEffect, useRef, useState } from "react";
import { placeContextualDock } from "./contextualDockPlacement.js";
import { CaptureUpdateAction, Excalidraw } from "@excalidraw/excalidraw";
import "../../features/frames/frameLook.js";
import ShortcutHelp from "../../ShortcutHelp";
import ToolOptionsDockBase from "./ToolOptionsDock";
import PrimaryDockBase from "./PrimaryDock";
import CanvasScrollbars from "./CanvasScrollbars";
import AlignmentGuides from "./AlignmentGuides";
import TextSizeIndicator from "./TextSizeIndicator";
import { attachTextEditorFrame } from "../../features/canvas/textEditorFrame.js";
import GridFillLayer from "./GridFillLayer";
import RichTextOverlay from "./RichTextOverlay";
import TextWidthHandle from "./TextWidthHandle";
import SlashMenu from "./SlashMenu";
import { attachRichTextEditor } from "../../features/canvas/richText/richEditor.js";
import ShapeMeasurements from "./ShapeMeasurements";
import RectangleTitles from "./RectangleTitles";
import CanvasLinkPills from "./CanvasLinkPills";
import DiagramTour from "./DiagramTour";
import ArrowVertexEditor from "./ArrowVertexEditor";
import CodeBlockLayer from "./CodeBlockLayer";
import MarkdownBoxLayer from "./MarkdownBoxLayer";
import TableLayer from "./TableLayer";
import NoteLayer from "./NoteLayer";
import CommentLayer from "./CommentLayer";
import { RemoteCursors, RemoteSelections } from "./CollaborationPresence";
import { getCanvasAppearanceBackground, getCanvasAppearanceRoughness, getCanvasAppearanceTheme } from "../../features/navigation/canvasAppearance.js";
import { DEFAULT_FONT_FAMILY_ID, newTextFontFamilyId } from "../../features/canvas/fontFamilyDefaults.js";
import { insertNote } from "../../features/canvas/note/noteScene.js";
import { handleStickyNoteRapidFlow, withoutNoteDates } from "../../features/canvas/stickyNoteFlow.js";
import { attachNudgeHistory } from "../../features/canvas/nudgeHistory.js";
import { applyMarkdownListEdit, getListPasteEdit, getListRenumberEdit, getMarkdownListEdit, getMarkdownHeadingInputEdit } from "../../features/canvas/markdownListShortcuts.js";
import { getScrollBackPlacement } from "../../features/canvas/scrollBackPlacement.js";
import { stripLegacyTextRuns } from "../../features/canvas/legacyTextRuns.js";
import { attachPasteHintGuard } from "../../features/canvas/pasteHintGuard.js";
import { watchHistorySteps } from "../../features/canvas/historyStep.js";
import { attachBeforeDraw } from "../../features/canvas/beforeDraw.js";
import { applyReconcile, connectorActivity, connectorReconcileKey, createConnectorMemory, reconcileConnectors } from "../../features/canvas/connectorBinding.js";
import { attachFocalZoom } from "../../features/canvas/focalZoom.js";
import { attachPasteCentering } from "../../features/canvas/pasteCentering.js";
import { workspaceFocusRect, spotlightGridPattern, workspaceCoarseGridPattern } from "../../features/canvas/gridSpotlight.js";
import { getLiveSelectedElements } from "../../features/canvas/liveSelection.js";
import { useContainerAutoExpand } from "../../features/canvas/containerAutoExpand/useContainerAutoExpand.js";
import { createTrailingCoalescer, isCoalescibleTextEdit, textEditSignature } from "../../features/canvas/textEditCoalescing.js";
import { isTransformGestureActive } from "../../features/canvas/transformGesture.js";
import { useViewportCenteredModals } from "../../features/canvas/useViewportCenteredModals.js";
import { useImageImport } from "../../features/canvas/imageImport/useImageImport.js";
import ImageSizeLimitModal from "../../features/canvas/imageImport/ImageSizeLimitModal.jsx";
import { useDashboardOpen } from "../../features/workspace/dashboardOpenState.js";
import { attachNewShapeStrokeWidth } from "../../features/canvas/newShapeStrokeWidth.js";
import { attachPresetShapeDrawing, attachRigidShapeGuard } from "../../features/canvas/presetShapeDrawing.js";
import { attachStampPlacing } from "../../features/canvas/stampPlacement.js";
import { appendFreeDrawPreviewSample, createFreeDrawElementFromSamples, getPointerEventSamples, renderFreeDrawPreview } from "../../features/canvas/freeDrawEngine.js";

// The docks do not follow a dragged element, so while a move / resize / rotate is running they receive a frozen
// `canvasRevision` and, being memoised, skip every per-frame render. They catch up when the gesture settles.
const PrimaryDock = memo(PrimaryDockBase);
const ToolOptionsDock = memo(ToolOptionsDockBase);

export default function SketchiziCanvas({
  savedSketch, isDarkTheme, handleExcalidrawAPI, handleChange, handleDrop,
  pageContext,
  todoItems = [],
  onTodoItemsChange,
  onOpenTodoTab,
  viewModeEnabled = false,
  apiRef,
  selectedElements = [], onClearSelection, canEdit = true,
  closeShortcuts, shortcutHelpOpen, setMinimapOpen, collaborationParticipants = [], collaborationSelfId, updateCollaborationCursor, onViewportChange,
  gridEnabled = false, gridStyle = "focus", canvasAppearance = "clean", onGridVisibilityChange,
  nativeMenuOpen = false,
  hudSuppressed = false,
  storageMode = "local",
  onToolStyleChange = null,
  showToast = null,
}) {
  const dashboardOpen = useDashboardOpen(); // the Postgres dashboard covers the canvas; its dock must not overlap the sidebar
  const canvasRootRef = useRef(null);
  useViewportCenteredModals(canvasRootRef);
  const containerAutoExpand = useContainerAutoExpand({ apiRef, canEdit, viewModeEnabled });
  const imageImport = useImageImport({ apiRef, canvasRootRef, canEdit, viewModeEnabled, showToast, storageMode });
  const collaborationCursorFrameRef = useRef(0);
  const pendingCollaborationCursorRef = useRef(null);
  const [canvasRevision, setCanvasRevision] = useState(0);
  // The dock button in use ("rounded-rectangle", "highlighter"...); the options bar names it on phones.
  const [dockToolId, setDockToolId] = useState(null);
  const canvasRevisionFrameRef = useRef(0);
  const gestureActiveRef = useRef(false);
  const dockRevisionRef = useRef(0);
  if (!gestureActiveRef.current) dockRevisionRef.current = canvasRevision;
  const spotlightNodeRef = useRef(null);
  const drawingPointerRef = useRef(null);
  const textEditingRef = useRef(false);
  const connectorMemoryRef = useRef(createConnectorMemory());
  const lastReconcileKeyRef = useRef("");
  const connectorReconcilingRef = useRef(false);

  // While a text box is open in the editor, CSS (alignment-guides.css) makes Excalidraw's own canvas
  // selection border transparent so the textarea's border is the only one. Excalidraw reads that color
  // when it draws, so repaint once as the editor appears and again as it goes away.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || typeof MutationObserver !== "function") return undefined;
    let editorOpen = !!root.querySelector(".excalidraw-textEditorContainer textarea");
    let frame = 0;
    const observer = new MutationObserver(() => {
      const open = !!root.querySelector(".excalidraw-textEditorContainer textarea");
      if (open === editorOpen) return;
      editorOpen = open;
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { frame = 0; apiRef?.current?.refresh?.(); });
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, [apiRef]);
  // Ink-Adaptive Hairline Ghost: one wrapper frame around the open text editor, tinted by the
  // text element's strokeColor (--active-ink) and grown with the textarea.
  useEffect(() => attachTextEditorFrame({ root: canvasRootRef.current, apiRef }), [apiRef]);
  // Free text nodes edit in a rich contentEditable mirror (inline formatting, live markdown, "/" menu).
  useEffect(() => attachRichTextEditor({ apiRef }), [apiRef]);
  // Focal-point zoom: track last clicked canvas point and route Ctrl/Cmd +/-/0 through it.
  useEffect(() => attachFocalZoom({ root: canvasRootRef.current, apiRef }), [apiRef]);
  // Excalidraw's "paste as a single element" hint: own a single timer and dismiss it on
  // paste-into-editor, Ctrl+Shift+V, canvas click, Escape, tab switch and unmount.
  useEffect(() => attachPasteHintGuard({ apiRef }), [apiRef]);
  // Pasted text/elements land at the cursor, or in the middle of the view when the cursor is not on the canvas.
  useEffect(() => {
    if (!canEdit || viewModeEnabled) return undefined;
    return attachPasteCentering({ apiRef, neverCapture: CaptureUpdateAction.NEVER });
  }, [apiRef, canEdit, viewModeEnabled]);
  const dropActiveRef = useRef(false);
  const workAnchorRef = useRef(null);
  const spotlightSelectedRef = useRef(selectedElements);
  spotlightSelectedRef.current = selectedElements;

  const cameraLockUpdateRef = useRef(false);
  const pagesMode = pageContext?.mode === "pages";

  // A Pages chapter is a bounded sheet, not an infinite canvas. Consume all
  // viewport-navigation gestures before Excalidraw can translate its camera.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !pagesMode) return undefined;
    const stopViewportGesture = (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
    };
    const onPointerDown = (event) => {
      if (event.button === 1 || event.pointerType === "touch") stopViewportGesture(event);
    };
    const onKeyDown = (event) => {
      if (event.code !== "Space" || event.repeat) return;
      if (event.target instanceof Element &&
          event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      stopViewportGesture(event);
    };
    root.addEventListener("wheel", stopViewportGesture, { capture: true, passive: false });
    root.addEventListener("touchmove", stopViewportGesture, { capture: true, passive: false });
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      root.removeEventListener("wheel", stopViewportGesture, true);
      root.removeEventListener("touchmove", stopViewportGesture, true);
      root.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [pagesMode]);

  // Excalidraw assigns "S" to its styling/color panel. While ANY element is
  // selected (shapes, text, images, ...) or a drawing tool is armed, swallow the shortcut so the panel
  // does not pop open. Window capture runs before Excalidraw's handlers.
  // Exceptions: typing in an input/textarea/contentEditable (so "s" types
  // normally) and an already-open color popover (where "s" picks a swatch).
  useEffect(() => {
    const handleSelectionShortcut = (event) => {
      if (event.key?.toLowerCase() !== "s" ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (document.querySelector(".app.is-thinking-active, .app.is-network-active")) return; // S is the Thinking Board's sticky-note tool
      if (event.target instanceof Element &&
        event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (textEditingRef.current) return;
      const root = canvasRootRef.current;
      if (root?.querySelector(".color-picker-popup, .color-picker__popover, .color-picker-content")) return;
      // Also blocked with nothing selected: pressing a shape tool key (e.g. D) and then S used to open the panel.
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation?.();
    };
    window.addEventListener("keydown", handleSelectionShortcut, true);
    return () => window.removeEventListener("keydown", handleSelectionShortcut, true);
  }, []);


  // The grid painter reads its inputs through a ref so its identity never changes. It used to be a
  // useCallback over savedSketch / pageContext / grid settings, and App passes a fresh pageContext
  // object on every render. Each App render (selecting the element you are about to drag is one)
  // therefore re-ran the gesture effect below mid-drag: its cleanup cleared drawingPointerRef, which
  // switched the per-frame canvasRevision bump back on, and it removed and re-inserted the grid
  // layer. The whole canvas and every overlay then re-rendered and re-measured on every pointer move.
  const gridPaintInputsRef = useRef(null);
  gridPaintInputsRef.current = { savedSketch, gridEnabled, gridStyle, pageContext };
  const paintWorkspaceGrid = useCallback(() => {
    const { savedSketch, gridEnabled, gridStyle, pageContext } = gridPaintInputsRef.current;
    const root = canvasRootRef.current;
    const node = spotlightNodeRef.current;
    if (!root || !node?.isConnected) return;
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const api = apiRef?.current;
    const state = api?.getAppState?.() || {};
    // Canvas patterns are a Sketchizi presentation layer, independent of
    // Excalidraw's native grid. This prevents the native grid from stacking
    // underneath the selected custom pattern.
    const showGrid = !!gridEnabled && pageContext?.mode !== "pages";
    node.classList.toggle("is-grid-enabled", !!showGrid);
    ["normal", "focus", "local", "dots", "columns", "coordinates"].forEach((style) => {
      node.classList.toggle(`is-${style}-style`, gridStyle === style);
    });

    // In Pages mode, clip column guides to the active page outline.
    const pageOutline = pageContext?.mode === "pages"
      ? document.querySelector(".canvas-pages-page-outline")
      : null;
    if (gridStyle === "columns" && pageOutline) {
      const layerRect = node.getBoundingClientRect();
      const pageRect = pageOutline.getBoundingClientRect();
      const left = Math.max(0, pageRect.left - layerRect.left);
      const top = Math.max(0, pageRect.top - layerRect.top);
      node.style.setProperty("--sk-grid-page-left", `${left}px`);
      node.style.setProperty("--sk-grid-page-top", `${top}px`);
      node.style.setProperty("--sk-grid-page-width", `${Math.max(0, Math.min(layerRect.width - left, pageRect.width))}px`);
      node.style.setProperty("--sk-grid-page-height", `${Math.max(0, Math.min(layerRect.height - top, pageRect.height))}px`);
      node.classList.add("is-page-bounded-columns");
    } else {
      node.classList.remove("is-page-bounded-columns");
    }
    if (!showGrid) {
      node.classList.remove("has-focus");
      return;
    }
    const fine = spotlightGridPattern(state);
    const coarse = workspaceCoarseGridPattern(state);
    node.style.setProperty("--sk-grid-size", `${fine.spacing}px`);
    node.style.setProperty("--sk-grid-offset-x", `${fine.offsetX}px`);
    node.style.setProperty("--sk-grid-offset-y", `${fine.offsetY}px`);
    node.style.setProperty("--sk-grid-coarse-size", `${coarse.spacing}px`);
    node.style.setProperty("--sk-grid-coarse-offset-x", `${coarse.offsetX}px`);
    node.style.setProperty("--sk-grid-coarse-offset-y", `${coarse.offsetY}px`);

    const editor = root.querySelector(".excalidraw-textEditorContainer textarea");
    const textActive = textEditingRef.current && !!editor;
    const editorBounds = textActive ? editor.getBoundingClientRect() : null;
    const anchor = textActive ? {
      x: editorBounds.left + editorBounds.width / 2 - rect.left,
      y: editorBounds.top + editorBounds.height / 2 - rect.top,
    } : (drawingPointerRef.current !== null || dropActiveRef.current)
      ? workAnchorRef.current
      : null;
    const focus = workspaceFocusRect({
      elements: api?.getSceneElements?.() || savedSketch?.elements || [],
      // Live selection, not the (coalesced) React snapshot, so the focus patch stays on the shape while it moves.
      selectedElements: getLiveSelectedElements(api, spotlightSelectedRef.current),
      state,
      width: rect.width,
      height: rect.height,
      anchor,
    });
    // The broad grid appears only when Show Grid is on. Detail exists when there is
    // content or a real editing gesture, never because the pointer hovered.
    node.classList.toggle("has-focus", !!focus);
    if (!focus) return;
    node.style.setProperty("--sk-grid-focus-left", `${focus.left}px`);
    node.style.setProperty("--sk-grid-focus-top", `${focus.top}px`);
    node.style.setProperty("--sk-grid-focus-width", `${focus.width}px`);
    node.style.setProperty("--sk-grid-focus-height", `${focus.height}px`);
  }, [apiRef]);
  // Grid settings, the loaded sketch and the page mode only need a repaint, never a re-attach.
  const pageMode = pageContext?.mode;
  const pageId = pageContext?.page?.id;
  useEffect(() => { paintWorkspaceGrid(); }, [paintWorkspaceGrid, savedSketch, gridEnabled, gridStyle, pageMode, pageId]);

  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    let layer = null;
    let frame = 0;
    let dropTimer = null;
    const schedulePaint = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        paintWorkspaceGrid();
      });
    };
    // The focus patch follows a shape while it is dragged / resized: React re-renders are paused while the pointer
    // is down, so repaint (DOM only, one per frame) straight from Excalidraw's change stream when something is selected.
    let unsubscribeScene = null;
    let detachStrokeWidth = null;
    let detachRigidGuard = null;
    let followedApi = null;
    const followScene = () => {
      const api = apiRef?.current;
      if (api === followedApi || !api?.onChange) return; // already following this editor instance
      unsubscribeScene?.();
      followedApi = api;
      unsubscribeScene = api.onChange((_elements, appState) => {
        if (appState?.newElement?.type === "freedraw") return;
        const ids = appState?.selectedElementIds || {};
        if (Object.keys(ids).some((id) => ids[id])) schedulePaint();
      });
      detachStrokeWidth?.();
      detachStrokeWidth = attachNewShapeStrokeWidth(api);
      detachRigidGuard?.();
      detachRigidGuard = attachRigidShapeGuard(root, api);
    };
    const attach = () => {
      followScene();
      const wrapper = root.querySelector(".excalidraw__canvas-wrapper");
      if (!wrapper || layer?.parentElement === wrapper) return;
      layer?.remove();
      layer = document.createElement("div");
      layer.className = "sketchizi-grid-spotlight";
      layer.setAttribute("aria-hidden", "true");
      wrapper.appendChild(layer);
      spotlightNodeRef.current = layer;
      schedulePaint();
    };
    const isDrawingCanvas = (target) =>
      target instanceof Element &&
      !!target.closest("canvas.excalidraw__canvas.interactive");
    const onPointerDown = (event) => {
      if (!canEdit || viewModeEnabled || !isDrawingCanvas(event.target) ||
        (event.pointerType === "mouse" && event.button !== 0)) return;
      drawingPointerRef.current = event.pointerId;
      followScene();
      // A local drawing gesture has no need to publish this user's remote
      // cursor. Cancel any queued presence update so it cannot compete with
      // the active pointer stream.
      pendingCollaborationCursorRef.current = null;
      if (collaborationCursorFrameRef.current) {
        cancelAnimationFrame(collaborationCursorFrameRef.current);
        collaborationCursorFrameRef.current = 0;
      }
      const rect = root.getBoundingClientRect();
      workAnchorRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      schedulePaint();
    };
    // Do not recalculate the workspace focus grid on every pen sample.
    // The focus anchor is captured at pointer-down and refreshed after the
    // gesture ends; Excalidraw owns the time-critical drawing pointer stream.

    const onPointerEnd = (event) => {
      if (drawingPointerRef.current !== event.pointerId) return;
      drawingPointerRef.current = null;
      workAnchorRef.current = null;
      schedulePaint();
      // Publish one settled revision after the gesture, not one React render
      // for every intermediate freehand sample.
      setCanvasRevision((revision) => revision + 1);
    };
    const isTextEditor = (event) =>
      event.target instanceof Element &&
      event.target.matches(".excalidraw-textEditorContainer textarea");
    const onTextFocus = (event) => {
      if (!canEdit || viewModeEnabled || !isTextEditor(event)) return;
      textEditingRef.current = true;
      schedulePaint();
    };
    const onTextBlur = (event) => {
      if (!isTextEditor(event)) return;
      textEditingRef.current = false;
      schedulePaint();
    };
    const onTextInput = (event) => {
      if (isTextEditor(event)) schedulePaint();
    };
    const onDrop = (event) => {
      if (!canEdit || viewModeEnabled || !(event.target instanceof Element) ||
        !event.target.closest(".excalidraw")) return;
      const rect = root.getBoundingClientRect();
      workAnchorRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      dropActiveRef.current = true;
      schedulePaint();
      if (dropTimer !== null) window.clearTimeout(dropTimer);
      dropTimer = window.setTimeout(() => {
        dropActiveRef.current = false;
        workAnchorRef.current = null;
        schedulePaint();
      }, 650);
    };
    const observer = new MutationObserver(attach);
    observer.observe(root, { childList: true, subtree: true });
    attach();
    root.addEventListener("pointerdown", onPointerDown, true);

    window.addEventListener("pointerup", onPointerEnd, true);
    window.addEventListener("pointercancel", onPointerEnd, true);
    root.addEventListener("focusin", onTextFocus, true);
    root.addEventListener("focusout", onTextBlur, true);
    root.addEventListener("input", onTextInput, true);
    root.addEventListener("drop", onDrop, true);
    window.addEventListener("resize", schedulePaint, { passive: true });
    return () => {
      observer.disconnect();
      detachStrokeWidth?.();
      detachRigidGuard?.();
      unsubscribeScene?.();
      root.removeEventListener("pointerdown", onPointerDown, true);

      window.removeEventListener("pointerup", onPointerEnd, true);
      window.removeEventListener("pointercancel", onPointerEnd, true);
      root.removeEventListener("focusin", onTextFocus, true);
      root.removeEventListener("focusout", onTextBlur, true);
      root.removeEventListener("input", onTextInput, true);
      root.removeEventListener("drop", onDrop, true);
      window.removeEventListener("resize", schedulePaint);
      if (dropTimer !== null) window.clearTimeout(dropTimer);
      if (frame) cancelAnimationFrame(frame);
      if (canvasRevisionFrameRef.current) cancelAnimationFrame(canvasRevisionFrameRef.current);
      canvasRevisionFrameRef.current = 0;
      layer?.remove();
      if (spotlightNodeRef.current === layer) spotlightNodeRef.current = null;
      drawingPointerRef.current = null;
      textEditingRef.current = false;
      dropActiveRef.current = false;
    };
  }, [canEdit, viewModeEnabled, paintWorkspaceGrid]);

  // Free-draw uses a dedicated input/render path rather than Excalidraw's
  // per-pointermove React state + full-stroke outline regeneration. Capture
  // high-frequency samples, paint an incremental Bézier preview, then
  // commit one native Excalidraw free-draw element on pointer-up.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) return undefined;

    let previewCanvas = null;
    let previewContext = null;
    let clearFrame = 0;
    let renderFrame = 0;
    let session = null;
    // The preview canvas is viewport-fixed, so client coordinates map
    // directly to its CSS pixel coordinate space.
    const PREVIEW_RECT = { left: 0, top: 0 };

    // Only shown while a stroke is in progress: a full-viewport layer above everything costs compositing on every
    // frame of the app even when it is empty.
    const showPreview = (visible) => {
      if (previewCanvas) previewCanvas.style.display = visible ? "block" : "none";
    };

    const clearPreview = () => {
      if (!previewContext || !previewCanvas) return;
      previewContext.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
      if (session) session.previewBounds = null;
    };

    // Paint at most twice per frame, however many pointer samples arrive (pens, raw updates and coalesced events
    // deliver several per frame): the first samples of a frame paint immediately, so latency stays as low as
    // painting per sample, and any later samples in the same frame are merged into one paint on the next frame.
    // Samples themselves only append points; each paint rebuilds the outline once.
    let previewDirty = false;
    const renderPreviewNow = () => {
      previewDirty = false;
      if (session && previewContext) renderFreeDrawPreview(previewContext, session, session.appState);
    };
    const schedulePreviewRender = () => {
      if (renderFrame) {
        previewDirty = true; // already painted this frame: merge into the next one
        return;
      }
      renderPreviewNow();
      renderFrame = requestAnimationFrame(() => {
        renderFrame = 0;
        if (previewDirty) renderPreviewNow();
      });
    };

    const redrawPreview = () => {
      if (!session || !previewContext) return;
      clearPreview();
      session.previewPoints = [];
      session.previewSmoother = null;
      for (const sample of session.samples) appendFreeDrawPreviewSample(session, sample, PREVIEW_RECT);
      renderPreviewNow();
    };

    const resizePreview = () => {
      if (!previewCanvas) return;
      const width = document.documentElement.clientWidth || window.innerWidth;
      const height = document.documentElement.clientHeight || window.innerHeight;
      const ratio = Math.max(1, window.devicePixelRatio || 1);
      previewCanvas.width = Math.max(1, Math.round(width * ratio));
      previewCanvas.height = Math.max(1, Math.round(height * ratio));
      previewCanvas.style.width = `${width}px`;
      previewCanvas.style.height = `${height}px`;
      previewContext = previewCanvas.getContext("2d", { alpha: true });
      previewContext?.setTransform(ratio, 0, 0, ratio, 0, 0);
      redrawPreview();
    };

    const attachPreview = () => {
      if (previewCanvas?.parentElement === document.body) return;
      previewCanvas?.remove();
      previewCanvas = document.createElement("canvas");
      previewCanvas.className = "sketchizi-free-draw-preview";
      previewCanvas.setAttribute("aria-hidden", "true");
      Object.assign(previewCanvas.style, {
        position: "fixed",
        inset: "0 auto auto 0",
        width: "100vw",
        height: "100vh",
        pointerEvents: "none",
        display: "none",
        visibility: "visible",
        opacity: "1",
        zIndex: "2147483647",
        transform: "translateZ(0)",
      });
      document.body.appendChild(previewCanvas);
      resizePreview();
    };

    const appendSamples = (activeSession, event) => {
      if (!previewContext) return;
      let changed = false;
      for (const sample of getPointerEventSamples(event)) {
        const previous = activeSession.samples[activeSession.samples.length - 1];
        if (
          previous &&
          previous.clientX === sample.clientX &&
          previous.clientY === sample.clientY &&
          previous.pressure === sample.pressure
        ) {
          continue;
        }
        activeSession.samples.push(sample);
        if (appendFreeDrawPreviewSample(activeSession, sample, PREVIEW_RECT)) changed = true;
      }
      if (changed) schedulePreviewRender();
    };

    const stopNativeEvent = (event) => {
      event.preventDefault?.();
      event.stopPropagation?.();
      event.stopImmediatePropagation?.();
    };

    const onPointerDown = (event) => {
      if (session || event.button !== 0 || event.isPrimary === false) return;
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("canvas.excalidraw__canvas.interactive")) return;

      const api = apiRef?.current;
      const appState = api?.getAppState?.();
      if (!api?.updateScene || appState?.activeTool?.type !== "freedraw") return;

      attachPreview();
      if (!previewContext) return;

      if (clearFrame) {
        cancelAnimationFrame(clearFrame);
        clearFrame = 0;
      }
      clearPreview();
      showPreview(true);
      session = {
        pointerId: event.pointerId,
        useRaw: event.pointerType === "pen" && "onpointerrawupdate" in window,
        receivedRaw: false,
        appState,
        pointerType: event.pointerType || "mouse",
        simulatePressure: event.pressure === 0.5,
        samples: [],
        previewPoints: [],
      };

      // The native event is stopped below, so Excalidraw never focuses its container for this stroke. Do it here:
      // otherwise a stroke drawn first leaves focus on the page and Ctrl+Z / Delete / shortcuts do nothing.
      const container = target.closest(".excalidraw-container");
      if (container && !container.contains(document.activeElement)) container.focus?.({ preventScroll: true });
      try {
        target.setPointerCapture?.(event.pointerId);
      } catch {
        // Window-level listeners still track the active pointer when capture
        // is unavailable (for example, on older browser implementations).
      }
      appendSamples(session, event);
      stopNativeEvent(event);
    };

    const onPointerMove = (event) => {
      if (!session || event.pointerId !== session.pointerId) return;
      stopNativeEvent(event);
      if (session.useRaw && session.receivedRaw) return;
      // Some browsers expose the raw-update property but do not emit the
      // event for a particular pointer. Fall back to coalesced pointermove.
      if (session.useRaw) session.useRaw = false;
      appendSamples(session, event);
    };

    const onPointerRawUpdate = (event) => {
      if (!session || event.pointerId !== session.pointerId) return;
      stopNativeEvent(event);
      if (!session.useRaw) return;
      session.receivedRaw = true;
      appendSamples(session, event);
    };

    const finishStroke = (event) => {
      if (!session || event.pointerId !== session.pointerId) return;
      const completed = session;
      stopNativeEvent(event);
      appendSamples(completed, event);
      // Paint the final samples now so the preview shows the whole stroke until Excalidraw paints the element.
      renderPreviewNow();

      try {
        const element = createFreeDrawElementFromSamples(completed.samples, completed.appState);
        const api = apiRef?.current;
        if (element && api?.updateScene) {
          const existing = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
          api.updateScene({
            elements: [...existing, element],
            captureUpdate: "IMMEDIATELY",
          });
        }
      } catch (error) {
        console.error("[Sketchizi] Free-draw commit failed:", error);
      }

      session = null;
      if (clearFrame) cancelAnimationFrame(clearFrame);
      // Let Excalidraw paint the committed scene before removing the preview.
      clearFrame = requestAnimationFrame(() => {
        clearFrame = requestAnimationFrame(() => {
          clearFrame = 0;
          if (!session) {
            clearPreview();
            showPreview(false);
          }
        });
      });
    };

    const onWindowBlur = () => {
      if (session) finishStroke({ pointerId: session.pointerId });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden" && session) {
        finishStroke({ pointerId: session.pointerId });
      }
    };

    attachPreview();
    root.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointermove", onPointerMove, true);
    window.addEventListener("pointerrawupdate", onPointerRawUpdate, true);
    window.addEventListener("pointerup", finishStroke, true);
    window.addEventListener("pointercancel", finishStroke, true);
    window.addEventListener("blur", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("resize", resizePreview, { passive: true });

    return () => {
      root.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointermove", onPointerMove, true);
      window.removeEventListener("pointerrawupdate", onPointerRawUpdate, true);
      window.removeEventListener("pointerup", finishStroke, true);
      window.removeEventListener("pointercancel", finishStroke, true);
      window.removeEventListener("blur", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("resize", resizePreview);
      if (clearFrame) cancelAnimationFrame(clearFrame);
      if (renderFrame) cancelAnimationFrame(renderFrame);
      previewCanvas?.remove();
      session = null;
    };
  }, [apiRef, canEdit, viewModeEnabled]);

  // Triangle, hexagon, database, funnel and sticky note: press, drag, release, like Rectangle.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) return undefined;
    const detachShapes = attachPresetShapeDrawing(root, apiRef);
    const detachStamps = attachStampPlacing(root, apiRef);
    return () => { detachShapes(); detachStamps(); };
  }, [apiRef, canEdit, viewModeEnabled]);

  const historyStepsRef = useRef(null);
  useEffect(() => {
    const steps = watchHistorySteps(window);
    historyStepsRef.current = steps;
    return () => { steps.stop(); historyStepsRef.current = null; };
  }, []);

  // Smart Connect: keep every bound line / arrow glued to its shape in the same tick as the
  // move, resize, align, nudge, undo / redo or duplicate that changed it.
  const glueConnectors = useCallback((elements, appState, { inPlace = false } = {}) => {
    const connectorApi = apiRef?.current;
    if (!connectorApi || !canEdit || viewModeEnabled || connectorReconcilingRef.current) return;
    const linear = appState?.selectedLinearElement;
    // Reconcile the live scene (not the onChange snapshot) so patches are never computed from stale
    // geometry and then applied over newer elements.
    const sceneElements = connectorApi.getSceneElementsIncludingDeleted?.() || elements || [];
    const activeIds = [
      appState?.newElement?.id, appState?.multiElement?.id, appState?.editingLinearElement?.elementId,
      linear?.isDragging ? linear.elementId : null, connectorActivity.dragId,
    ];
    // Only a selected connector can have an endpoint edited by the user (see reconcileConnectors).
    // Undo / redo moves ends too, but never as an edit: those ends go back onto their shape.
    const selectedIds = historyStepsRef.current?.isActive() ? []
      : Object.keys(appState?.selectedElementIds || {}).filter((id) => appState.selectedElementIds[id]);
    // Pan, zoom, hover and other appState-only changes leave every input of the reconcile unchanged: skip the
    // whole-scene pass (it rebuilt several maps and a signature per shape on every such change).
    const reconcileKey = connectorReconcileKey(sceneElements, activeIds, selectedIds);
    if (reconcileKey === lastReconcileKeyRef.current) return;
    const result = reconcileConnectors(sceneElements, { memory: connectorMemoryRef.current, activeIds, selectedIds });
    lastReconcileKeyRef.current = reconcileKey;
    if (!result.patches.size && !result.shapePatches.size) return;
    connectorReconcilingRef.current = true;
    try {
      if (inPlace && connectorApi.mutateElement) {
        // Mid-gesture only the moved connectors change, the way Excalidraw moves the shape itself. Handing back the
        // whole scene copied and compared every element of the board on every move.
        const patches = [...result.shapePatches, ...result.patches];
        const byId = new Map(patches.map(([id]) => [id, null]));
        for (const element of sceneElements) if (byId.has(element?.id)) byId.set(element.id, element);
        patches.forEach(([id, patch], index) => {
          const element = byId.get(id);
          if (element) connectorApi.mutateElement(element, patch, index === patches.length - 1);
        });
        return;
      }
      connectorApi.updateScene({
        elements: applyReconcile(sceneElements, result),
        captureUpdate: "NEVER",
      });
    } finally {
      connectorReconcilingRef.current = false;
    }
  }, [apiRef, canEdit, viewModeEnabled]);
  // While shapes are dragged or resized, do that before Excalidraw draws the frame, not after it: afterwards the
  // whole canvas had to be drawn a second time on every move.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) return undefined;
    return attachBeforeDraw(root, () => {
      const appState = apiRef?.current?.getAppState?.();
      if (isTransformGestureActive(appState)) glueConnectors(null, appState, { inPlace: true });
    });
  }, [apiRef, canEdit, viewModeEnabled, glueConnectors]);

  // Revision bump (grid + overlay repaint), connector reconcile and container auto-fit for one scene change.
  // Plain typing in a text box runs this once typing pauses instead of on every keystroke.
  const runCanvasSceneWork = useCallback((elements, appState) => {
    // Excalidraw can emit many scene changes during a single freehand gesture.
    // Avoid driving a React render (and grid/overlay recalculation) for every
    // point. While drawing, pointer-up publishes the settled revision.
    if (drawingPointerRef.current === null && !canvasRevisionFrameRef.current) {
      canvasRevisionFrameRef.current = requestAnimationFrame(() => {
        canvasRevisionFrameRef.current = 0;
        setCanvasRevision((revision) => revision + 1);
      });
    }
    glueConnectors(elements, appState);
    // Moving, resizing or rotating never changes bound text, so the auto-fit scan waits for the gesture to settle.
    if (!isTransformGestureActive(appState)) containerAutoExpand.onSceneChange(elements, appState);
  }, [glueConnectors, containerAutoExpand.onSceneChange]);
  const lastTextEditSignatureRef = useRef(null);
  const canvasSceneWorkRunRef = useRef(null);
  canvasSceneWorkRunRef.current = runCanvasSceneWork;
  const canvasSceneWorkCoalescerRef = useRef(null);
  if (!canvasSceneWorkCoalescerRef.current) {
    canvasSceneWorkCoalescerRef.current = createTrailingCoalescer((elements, appState) => canvasSceneWorkRunRef.current?.(elements, appState));
  }
  useEffect(() => {
    const coalescer = canvasSceneWorkCoalescerRef.current;
    return () => coalescer.cancel();
  }, []);

  const handleSceneChange = useCallback((elements, appState, files) => {
    if (pageContext?.mode === "pages") {
      const zoomValue = Number(appState?.zoom?.value ?? appState?.zoom ?? 1);
      const cameraNeedsLock = appState?.scrollX !== 0 || appState?.scrollY !== 0 || zoomValue !== 1;
      const handToolActive = appState?.activeTool?.type === "hand";
      if ((cameraNeedsLock || handToolActive) && !cameraLockUpdateRef.current) {
        cameraLockUpdateRef.current = true;
        apiRef?.current?.updateScene?.({
          appState: {
            scrollX: 0,
            scrollY: 0,
            zoom: { value: 1 },
            ...(handToolActive ? { activeTool: { type: "selection" } } : {}),
          },
          captureUpdate: "NEVER",
        });
        requestAnimationFrame(() => { cameraLockUpdateRef.current = false; });
        appState = {
          ...appState,
          scrollX: 0,
          scrollY: 0,
          zoom: { value: 1 },
          ...(handToolActive ? { activeTool: { type: "selection" } } : {}),
        };
      }
    }
    gestureActiveRef.current = isTransformGestureActive(appState);
    const coalescer = canvasSceneWorkCoalescerRef.current;
    const typing = isCoalescibleTextEdit(lastTextEditSignatureRef.current, appState);
    lastTextEditSignatureRef.current = textEditSignature(appState);
    if (typing) {
      coalescer.schedule(elements, appState);
    } else {
      coalescer.cancel();
      runCanvasSceneWork(elements, appState);
    }
    handleChange?.(elements, appState, files);
  }, [apiRef, canEdit, viewModeEnabled, handleChange, pageContext?.mode, runCanvasSceneWork]);
  // Safety net: whatever Excalidraw reports, letting go of the pointer (or losing the window) ends the
  // gesture, so the docks can never stay frozen on a stale "dragging" flag.
  useEffect(() => {
    const releaseGesture = () => {
      if (!gestureActiveRef.current) return;
      gestureActiveRef.current = false;
      setCanvasRevision((revision) => revision + 1);
    };
    window.addEventListener("pointerup", releaseGesture, true);
    window.addEventListener("pointercancel", releaseGesture, true);
    window.addEventListener("blur", releaseGesture);
    return () => {
      window.removeEventListener("pointerup", releaseGesture, true);
      window.removeEventListener("pointercancel", releaseGesture, true);
      window.removeEventListener("blur", releaseGesture);
    };
  }, []);
  const handleViewportChange = useCallback((...args) => {
    if (!canvasRevisionFrameRef.current) {
      canvasRevisionFrameRef.current = requestAnimationFrame(() => {
        canvasRevisionFrameRef.current = 0;
        setCanvasRevision((revision) => revision + 1);
      });
    }
    onViewportChange?.(...args);
  }, [onViewportChange]);
  const registerExcalidrawAPI = useCallback((api) => {
    handleExcalidrawAPI?.(api);
    setCanvasRevision((revision) => revision + 1);
  }, [handleExcalidrawAPI]);

  useEffect(() => {
    // Follow scene content and the viewport, not arbitrary mouse movement.
    paintWorkspaceGrid();
  }, [canvasRevision, selectedElements, paintWorkspaceGrid]);

  useEffect(() => {
    const element = canvasRootRef.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setCanvasRevision((revision) => revision + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Keep contextual formatting controls in the bottom-center workspace slot.
  // The Primary Dock remains independently fixed along the left edge.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    let frame = 0;
    const positionContextualDock = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const dock = root.querySelector(".sketchizi-tool-options-dock");
        if (!dock) return;
        const canvasRect = root.getBoundingClientRect();
        const dockRect = dock.getBoundingClientRect();
        // In the installed PWA the canvas box can extend below the visible viewport (OS taskbar / title-bar overlay),
        // so never anchor the dock lower than the real viewport bottom.
        const viewportBottom = window.visualViewport
          ? window.visualViewport.offsetTop + window.visualViewport.height
          : window.innerHeight;
        const anchorBottom = Math.min(canvasRect.bottom, viewportBottom || canvasRect.bottom);
        const bar = dock.querySelector(".sk-opt-bar");
        const tools = root.querySelector(".sketchizi-tool-sidebar");
        const toolsRect = tools?.getBoundingClientRect();
        const { left, top, maxWidth } = placeContextualDock({
          toolRowTop: tools?.classList.contains("is-row") ? toolsRect.top : null,
          toolsRight: toolsRect?.width ? toolsRect.right : canvasRect.left,
          canvasLeft: canvasRect.left, canvasTop: canvasRect.top, canvasWidth: canvasRect.width, bottom: anchorBottom,
          contentWidth: bar ? dockRect.width - bar.clientWidth + bar.scrollWidth : dockRect.width, dockHeight: dockRect.height,
        });
        dock.style.setProperty("position", "fixed", "important");
        dock.style.setProperty("left", `${left}px`, "important");
        dock.style.setProperty("top", `${top}px`, "important");
        dock.style.setProperty("right", "auto", "important");
        dock.style.setProperty("bottom", "auto", "important");
        dock.style.setProperty("transform", "none", "important");
        dock.style.setProperty("z-index", "var(--sk-dock-layer, 10030)", "important"); // lowered under open dialogs, drawing-dock.css
        dock.style.setProperty("max-width", `calc(${maxWidth}px)`, "important");
      });
    };
    // Overlays that follow a dragged element mutate the DOM every frame; re-measuring the dock for each of those
    // forces a layout per frame, so placement waits until the gesture settles.
    const observer = new MutationObserver(() => { if (!gestureActiveRef.current) positionContextualDock(); });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(positionContextualDock)
      : null;
    resizeObserver?.observe(root);
    window.addEventListener("resize", positionContextualDock);
    window.addEventListener("scroll", positionContextualDock, true);
    positionContextualDock();
    return () => {
      observer.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener("resize", positionContextualDock);
      window.removeEventListener("scroll", positionContextualDock, true);
      cancelAnimationFrame(frame);
      const dock = root.querySelector(".sketchizi-tool-options-dock");
      if (dock) ["position", "left", "top", "right", "bottom", "transform", "z-index", "max-width"].forEach((property) => dock.style.removeProperty(property));
    };
  }, []);

  // Keep the native navigation area minimal; only reposition the scroll-back control.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root) return undefined;
    let disposed = false;
    let observer;
    let observedContextualDock = null;
    const resizeObserver = typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(() => placeScrollBackControl())
      : null;
    let cachedScrollBackButton = null;
    const findScrollBackButton = () => {
      // Scanning every button in the subtree on each DOM mutation is expensive; remember the match until it leaves the DOM.
      if (cachedScrollBackButton?.isConnected) return cachedScrollBackButton;
      cachedScrollBackButton = [...root.querySelectorAll("button, [role='button']")].find((candidate) => {
        const label = [
          candidate.getAttribute("aria-label"),
          candidate.getAttribute("title"),
          candidate.textContent,
        ].filter(Boolean).join(" ").replace(/\\s+/g, " ").trim();
        return /scroll back to content/i.test(label);
      }) || null;
      return cachedScrollBackButton;
    };
    const placeScrollBackControl = () => {
      const button = findScrollBackButton();
      if (!button) return;
      button.classList.add("sketchizi-scroll-back-control");
      button.dataset.sketchiziTooltip = "Scroll back to content";
      if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", "Scroll back to content");

      // Anchor the native action to the canvas bottom edge, independently of
      // the primary dock's position or orientation.
      const canvasRect = root.getBoundingClientRect();
      const position = getScrollBackPlacement({
        dock: {
          left: canvasRect.left,
          right: canvasRect.right,
          top: canvasRect.top,
          bottom: canvasRect.bottom,
          width: canvasRect.width,
          height: canvasRect.height,
        },
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        bottomAligned: true,
        gap: 16,
      });

      // The contextual dock also occupies the bottom-center canvas slot.
      // When it is open, lift the scroll-back action just above it so both
      // controls remain visible and independently clickable.
      const contextualDock = root.querySelector(".sketchizi-tool-options-dock");
      if (contextualDock !== observedContextualDock) {
        if (observedContextualDock) resizeObserver?.unobserve(observedContextualDock);
        observedContextualDock = contextualDock;
        if (observedContextualDock) resizeObserver?.observe(observedContextualDock);
      }
      if (contextualDock && contextualDock.getClientRects().length) {
        const contextualRect = contextualDock.getBoundingClientRect();
        const buttonHeight = button.getBoundingClientRect().height || 42;
        const buttonWidth = button.getBoundingClientRect().width || 148;
        const overlapsHorizontally = position.left < contextualRect.right &&
          position.left + buttonWidth > contextualRect.left;
        const liftedTop = contextualRect.top - buttonHeight - 12;
        if (overlapsHorizontally && liftedTop >= canvasRect.top + 8) {
          position.top = Math.min(position.top, Math.round(liftedTop));
        } else if (overlapsHorizontally) {
          const rightSpace = canvasRect.right - contextualRect.right;
          const leftSpace = contextualRect.left - canvasRect.left;
          if (rightSpace >= buttonWidth + 12) {
            position.left = Math.round(contextualRect.right + 12);
          } else if (leftSpace >= buttonWidth + 12) {
            position.left = Math.round(contextualRect.left - buttonWidth - 12);
          }
        }
      }
      button.style.setProperty("position", "fixed", "important");
      button.style.setProperty("left", `${position.left}px`, "important");
      button.style.setProperty("top", `${position.top}px`, "important");
      button.style.setProperty("right", "auto", "important");
      button.style.setProperty("bottom", "auto", "important");
      button.style.setProperty("z-index", "var(--sk-dock-layer, 10040)", "important");
    };
    const suppressNativeScrollBackTooltip = () => {
      document.querySelectorAll('[role="tooltip"]').forEach((tooltip) => {
        if (tooltip.classList.contains("sketchizi-toolbar-tooltip")) return;
        if (!/scroll back to content/i.test(tooltip.textContent || "")) return;
        tooltip.style.setProperty("display", "none", "important");
      });
    };
    const syncNavigationControls = () => {
      if (disposed || gestureActiveRef.current) return;
      suppressNativeScrollBackTooltip();
      const zoomActions = root.querySelector(".zoom-actions");
      if (!zoomActions) {
        placeScrollBackControl();
        return;
      }
      placeScrollBackControl();

      const nativeTitles = [
        [".zoom-out", "Zoom out"],
        [".zoom-in", "Zoom in"],
        [".reset-zoom", "Reset zoom to 100%"],
        [".undo-button", "Undo (Ctrl/Cmd+Z)"],
        [".redo-button", "Redo (Ctrl+Y / Cmd+Shift+Z)"],
      ];
      nativeTitles.forEach(([selector, title]) => {
        root.querySelectorAll(selector).forEach((button) => {
          if (!button.getAttribute("title")) button.setAttribute("title", title);
        });
      });
    };
    syncNavigationControls();
    observer = new MutationObserver(syncNavigationControls);
    observer.observe(root, { childList: true, subtree: true });
    resizeObserver?.observe(root);
    window.addEventListener("resize", placeScrollBackControl);
    const tooltipObserver = new MutationObserver(suppressNativeScrollBackTooltip);
    tooltipObserver.observe(document.body, { childList: true, subtree: true });
    suppressNativeScrollBackTooltip();
    return () => {
      disposed = true;
      observer?.disconnect();
      resizeObserver?.disconnect();
      observedContextualDock = null;
      window.removeEventListener("resize", placeScrollBackControl);
      tooltipObserver.disconnect();
      root.querySelectorAll(".sketchizi-scroll-back-control").forEach((button) => {
        button.classList.remove("sketchizi-scroll-back-control");
        ["position", "left", "top", "right", "bottom", "z-index"].forEach((property) => button.style.removeProperty(property));
      });
    };
  }, [apiRef, canEdit, viewModeEnabled]);

  // Markdown-style list shortcuts are handled by the existing Excalidraw text
  // textarea. Keep list markers as plain text for native scene compatibility.
  useEffect(() => {
    const root = canvasRootRef.current;
    if (!root || !canEdit || viewModeEnabled) return undefined;
    const isEditorTextarea = (target) => target instanceof HTMLTextAreaElement &&
      target.matches(".excalidraw-textEditorContainer textarea");
    const getEditingElement = () => {
      const api = apiRef?.current;
      const id = api?.getAppState?.()?.editingTextElement?.id;
      if (!id) return null;
      const elements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
      return elements.find((element) => element.id === id) || null;
    };
    // Heading style lives on the whole text box. Bold is recorded in
    // customData (Excalidraw text has no native font weight).
    const applyHeadingStyle = (edit) => {
      const api = apiRef?.current;
      const editing = getEditingElement();
      if (!api || !editing) return;
      const customData = { ...(editing.customData || {}) };
      if (edit.headingLevel) { customData.markdownHeading = edit.headingLevel; customData.fontWeight = 700; }
      else { delete customData.markdownHeading; delete customData.fontWeight; }
      const elements = api.getSceneElementsIncludingDeleted?.() || api.getSceneElements?.() || [];
      api.updateScene?.({
        elements: elements.map((element) => element.id === editing.id
          ? {
            ...element,
            fontSize: edit.headingFontSize,
            customData,
            version: (Number(element.version) || 0) + 1,
            versionNonce: Math.floor(Math.random() * 2147483647),
            updated: Date.now(),
          }
          : element),
        captureUpdate: "IMMEDIATELY",
      });
    };
    const handleMarkdownListKeyDown = (event) => {
      const textarea = event.target;
      if (!isEditorTextarea(textarea) || event.isComposing) return;
      const edit = getMarkdownListEdit({
        value: textarea.value,
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd,
        key: event.key,
        shiftKey: event.shiftKey,
        isHeading: Boolean(getEditingElement()?.customData?.markdownHeading),
      });
      if (!edit) return;
      event.preventDefault();
      event.stopPropagation();
      applyMarkdownListEdit(textarea, edit);
      if (edit.headingFontSize) applyHeadingStyle(edit);
    };
    // Fallback for keyboards/IMEs where keydown does not report " ".
    const handleMarkdownHeadingInput = (event) => {
      const textarea = event.target;
      if (!isEditorTextarea(textarea) || event.isComposing) return;
      const edit = getMarkdownHeadingInputEdit({
        value: textarea.value,
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd,
      });
      if (!edit) return;
      applyMarkdownListEdit(textarea, edit);
      applyHeadingStyle(edit);
    };
    // Multi-line paste in a list: strip duplicate markers, then cascade-renumber the block.
    const handleMarkdownListPaste = (event) => {
      const textarea = event.target;
      if (!isEditorTextarea(textarea)) return;
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      const edit = getListPasteEdit({
        value: textarea.value,
        selectionStart: textarea.selectionStart,
        selectionEnd: textarea.selectionEnd,
        text,
      });
      if (!edit) return;
      event.preventDefault();
      event.stopPropagation();
      applyMarkdownListEdit(textarea, { ...edit, inputType: "insertFromPaste" });
    };
    // Deleting or cutting whole lines (Backspace joining lines, Delete, Cut) cascades the numbers below.
    const lineCounts = new WeakMap();
    const handleListBeforeInput = (event) => {
      const textarea = event.target;
      if (isEditorTextarea(textarea) && String(event.inputType || "").startsWith("delete")) {
        lineCounts.set(textarea, textarea.value.split("\n").length);
      }
    };
    const handleListDeleteInput = (event) => {
      const textarea = event.target;
      if (!isEditorTextarea(textarea) || event.isComposing || !String(event.inputType || "").startsWith("delete")) return;
      const before = lineCounts.get(textarea);
      lineCounts.delete(textarea);
      if (!before || textarea.value.split("\n").length >= before) return;
      const edit = getListRenumberEdit({ value: textarea.value, selectionStart: textarea.selectionStart });
      if (edit) applyMarkdownListEdit(textarea, edit);
    };
    root.addEventListener("input", handleMarkdownHeadingInput, true);
    root.addEventListener("keydown", handleMarkdownListKeyDown, true);
    root.addEventListener("paste", handleMarkdownListPaste, true);
    root.addEventListener("beforeinput", handleListBeforeInput, true);
    root.addEventListener("input", handleListDeleteInput, true);
    return () => {
      root.removeEventListener("keydown", handleMarkdownListKeyDown, true);
      root.removeEventListener("input", handleMarkdownHeadingInput, true);
      root.removeEventListener("paste", handleMarkdownListPaste, true);
      root.removeEventListener("beforeinput", handleListBeforeInput, true);
      root.removeEventListener("input", handleListDeleteInput, true);
    };
  }, [canEdit, viewModeEnabled]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!apiRef?.current || !canEdit || viewModeEnabled) return;
      handleStickyNoteRapidFlow(event, apiRef.current, (box) => insertNote(apiRef.current, box));
    };
    // Capture phase: with a sticky note selected, Tab / Enter belong to the rapid flow wherever focus is. In the bubble
    // phase Excalidraw saw Enter first whenever the canvas had focus (it opened the label editor instead), so the flow
    // only worked by accident while focus sat on a toolbar button.
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [apiRef, canEdit, viewModeEnabled]);

  useEffect(() => {
    if (!canEdit || viewModeEnabled) return undefined;
    return attachNudgeHistory(() => apiRef?.current);
  }, [apiRef, canEdit, viewModeEnabled]);

  // Coalesce high-frequency pointer events before updating collaboration
  // presence. This keeps remote-cursor work to at most one update per frame
  // and avoids competing with Excalidraw's time-critical pen event handling.
  const updateCursorFromPointer = (event) => {
    // Prioritize the local stroke over collaboration presence while drawing.
    if (drawingPointerRef.current !== null) return;
    const target = event.target;
    pendingCollaborationCursorRef.current = target instanceof Element && target.closest("canvas")
      ? { clientX: event.clientX, clientY: event.clientY, onCanvas: true }
      : { onCanvas: false };
    if (collaborationCursorFrameRef.current) return;
    collaborationCursorFrameRef.current = requestAnimationFrame(() => {
      collaborationCursorFrameRef.current = 0;
      const pending = pendingCollaborationCursorRef.current;
      pendingCollaborationCursorRef.current = null;
      if (!pending?.onCanvas) {
        updateCollaborationCursor?.(null);
        return;
      }
      const root = canvasRootRef.current;
      if (!root) return;
      const rect = root.getBoundingClientRect();
      updateCollaborationCursor?.({ x: pending.clientX - rect.left, y: pending.clientY - rect.top });
    });
  };
  const clearRemoteCursor = () => {
    pendingCollaborationCursorRef.current = null;
    if (collaborationCursorFrameRef.current) {
      cancelAnimationFrame(collaborationCursorFrameRef.current);
      collaborationCursorFrameRef.current = 0;
    }
    updateCollaborationCursor?.(null);
  };

  useEffect(() => () => {
    if (collaborationCursorFrameRef.current) cancelAnimationFrame(collaborationCursorFrameRef.current);
    collaborationCursorFrameRef.current = 0;
    pendingCollaborationCursorRef.current = null;
  }, []);
  const visibleSceneElements = apiRef?.current?.getSceneElements?.() || savedSketch?.elements || [];
  const isCanvasEmpty = visibleSceneElements.every((element) => element?.isDeleted || element?.deleted);
  const activeAppearance = ["sketch", "clean", "chalkboard"].includes(canvasAppearance) ? canvasAppearance : "clean";
  // Excalidraw's initialData is mount-only. Freeze it for this editor
  // instance; cloud loads and canvas-tab switches update the live scene via
  // api.updateScene and must never feed a new initialization object back in.
  const [excalidrawInitialData] = useState(() => ({
    elements: stripLegacyTextRuns(savedSketch?.elements || []).elements,
    appState: {
      ...(savedSketch?.appState || {}),
      zenModeEnabled: false,
      zoom: { value: savedSketch?.appState?.zoom?.value ?? savedSketch?.appState?.zoom ?? 1 },
      currentItemFontFamily: newTextFontFamilyId(savedSketch?.appState?.currentItemFontFamily) ?? DEFAULT_FONT_FAMILY_ID,
      viewBackgroundColor: savedSketch?.appState?.viewBackgroundColor || getCanvasAppearanceBackground(activeAppearance, isDarkTheme),
      ...(pageContext?.mode === "pages" ? { viewBackgroundColor: "transparent" } : {}),
      currentItemRoughness: savedSketch?.appState?.currentItemRoughness ?? (savedSketch ? 1 : getCanvasAppearanceRoughness(activeAppearance)),
      gridModeEnabled: Boolean(savedSketch?.appState?.gridModeEnabled),
    },
    files: savedSketch?.files || {},
  }));

  useEffect(() => {
    if (pageContext?.mode !== "pages") return;
    apiRef?.current?.updateScene?.({ appState: { viewBackgroundColor: "transparent" }, captureUpdate: "NEVER" });
  }, [pageContext?.mode, pageContext?.page?.id, isDarkTheme, apiRef]);

  return (
    <main ref={canvasRootRef} className={`${viewModeEnabled ? "canvas viewer-mode" : "canvas"} canvas-appearance-${activeAppearance}${pageContext?.mode === "pages" ? " pages-canvas-wrapper" : ""}`} data-canvas-tool={apiRef?.current?.getAppState?.()?.activeTool?.type || "selection"} data-canvas-appearance={activeAppearance} onDropCapture={handleDrop} onPointerMove={updateCursorFromPointer} onPointerLeave={clearRemoteCursor}>
      {!hudSuppressed && !dashboardOpen && <PrimaryDock
        rootRef={canvasRootRef}
        apiRef={apiRef}
        selectedElements={selectedElements}
        canEdit={canEdit && !viewModeEnabled}
        isDarkTheme={isDarkTheme}
        canvasRevision={dockRevisionRef.current}
        nativeMenuOpen={nativeMenuOpen}
        onToolStyleChange={onToolStyleChange}
        onOpenTodoTab={onOpenTodoTab}
        onActiveToolChange={setDockToolId}
      />}
      <Excalidraw
        // Preserve the drawing background when restoring a scene.
        initialData={excalidrawInitialData}
        excalidrawAPI={registerExcalidrawAPI}
        onExcalidrawAPI={registerExcalidrawAPI}
        theme={getCanvasAppearanceTheme(activeAppearance, isDarkTheme)}
        viewModeEnabled={viewModeEnabled || hudSuppressed}
        aiEnabled={true}
        onChange={handleSceneChange}
        onDuplicate={withoutNoteDates}
        onScrollChange={handleViewportChange}
      />
      {!hudSuppressed && <ToolOptionsDock apiRef={apiRef} selectedElements={selectedElements} onClearSelection={onClearSelection} canvasRevision={dockRevisionRef.current} canEdit={canEdit && !viewModeEnabled} onToolStyleChange={onToolStyleChange} dockToolId={dockToolId} />}
      <GridFillLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} />
      <RichTextOverlay apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit && !viewModeEnabled} />
      <TextWidthHandle apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit && !viewModeEnabled} />
      <SlashMenu />
      <AlignmentGuides canvasRootRef={canvasRootRef} apiRef={apiRef} canEdit={canEdit} viewModeEnabled={viewModeEnabled} />
      <ArrowVertexEditor apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit} viewModeEnabled={viewModeEnabled || hudSuppressed} />
      <ShapeMeasurements apiRef={apiRef} canvasRootRef={canvasRootRef} selectedElements={selectedElements} canvasRevision={canvasRevision} viewModeEnabled={viewModeEnabled} isDarkTheme={isDarkTheme} />
      <RectangleTitles
        api={apiRef.current}
        canvasRootRef={canvasRootRef}
        elements={visibleSceneElements}
        pageContext={pageContext}
        canEdit={canEdit && !viewModeEnabled}
      />
      <CanvasLinkPills api={apiRef.current} canvasRootRef={canvasRootRef} elements={visibleSceneElements} canEdit={canEdit && !viewModeEnabled} />
      {!hudSuppressed && !dashboardOpen && <DiagramTour api={apiRef.current} canvasRootRef={canvasRootRef} elements={visibleSceneElements} />}
      <CodeBlockLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit} viewModeEnabled={viewModeEnabled || hudSuppressed} canvasTheme={getCanvasAppearanceTheme(activeAppearance, isDarkTheme)} sceneKey={savedSketch} />
      <MarkdownBoxLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit} viewModeEnabled={viewModeEnabled || hudSuppressed} canvasTheme={getCanvasAppearanceTheme(activeAppearance, isDarkTheme)} sceneKey={savedSketch} />
      <TableLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit} viewModeEnabled={viewModeEnabled || hudSuppressed} canvasTheme={getCanvasAppearanceTheme(activeAppearance, isDarkTheme)} sceneKey={savedSketch} />
      <NoteLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit && !viewModeEnabled && !hudSuppressed} sceneKey={savedSketch} />
      {!hudSuppressed && <CommentLayer apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} canEdit={canEdit && !viewModeEnabled} />}
      <TextSizeIndicator apiRef={apiRef} canvasRootRef={canvasRootRef} selectedElements={selectedElements} canvasRevision={canvasRevision} />
      <RemoteCursors participants={collaborationParticipants} selfId={collaborationSelfId} />
      <RemoteSelections participants={collaborationParticipants} selfId={collaborationSelfId} apiRef={apiRef} />
      <CanvasScrollbars apiRef={apiRef} canvasRootRef={canvasRootRef} canvasRevision={canvasRevision} disabled={pageContext?.mode === "pages"} />
      <ShortcutHelp open={shortcutHelpOpen} onClose={closeShortcuts} />
      <ImageSizeLimitModal prompt={imageImport.prompt} isDarkTheme={isDarkTheme} onShrink={imageImport.confirmShrink} onCancel={imageImport.cancelPrompt} />
    </main>
  );
}

import useOnePanel from "../navigation/onePanel.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { CaptureUpdateAction, getCommonBounds } from "@excalidraw/excalidraw";
import {
  CAMERA_DURATION_MS,
  FRAME_FIT_FACTOR,
  DEFAULT_FRAME_SIZE,
  FRAME_EDIT_HEIGHT_FACTOR,
  getEditInsets,
  FRAME_GAP,
  PRESENT_CAMERA_DURATION_MS,
  formatFrameCounter,
  getBoardFrames, showsEveryFrame,
  getFrameLabel,
  getFrameScreenRect,
  getFrameViewport,
  nextFrameName,
  nextFrameOrder,
  numberNewFrames,
  planNewFramePlacement,
  planNextSlide,
  presentViewport,
  reorderFrames,
  withFrameData,
} from "./frameModel.js";
import { EMPTY_BOARD, readBoard } from "./frameBoard.js";
import { createFrameElement } from "./frameElements.js";
import { createCameraController } from "./frameCamera.js";
import FrameJumpList from "./FrameJumpList.jsx";
import FrameSlides from "./FrameSlides.jsx";
import SlideSteps, { useSlideSteps } from "./SlideSteps.jsx";
import SlideInk, { useSlideInk } from "./SlideInk.jsx";
import useSlideZoom from "./useSlideZoom.js";
import useSlidePointer from "./useSlidePointer.js";
import { viewOfRect } from "./slideZoom.js";
import FrameLaser from "./FrameLaser.jsx";
import FrameStage from "./FrameStage.jsx";
import { PRESENT_EVENT, SLIDES_EVENT, setPresentable } from "./presentEvent.js";
import { SLIDE_STEPS_KEY, hasSlideSteps, slideParts } from "./slideParts.js";
import { elementsOnFrame } from "./framePictures.js";
import { withoutComments } from "../comments/commentModel.js";
import { takeKeyboard } from "./presenterKeys.js";
import useFrameContainment from "./useFrameContainment.js";
import useFrameNumbers from "./useFrameNumbers.js";
import "./frames.css";

const Glyph = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Undo and the other canvas keys need the focus on the canvas. */
const focusCanvas = () => document.querySelector(".excalidraw-container")?.focus({ preventScroll: true });

/** The slides open under the tab they belong to. */
const slidesLeft = () => Math.max(12, Math.min(document.querySelector(".canvas-tab-item.is-active")?.getBoundingClientRect().left || 12, window.innerWidth - 236));

/**
 * Floating Frames-mode dock:  [ ‹ ] 01 / 03 [ › ] | [ ▢ Name ⌄ ] [ + Frame ]
 * Presenting starts from the button on the tab.
 * A normal canvas (`storyboard` false) has nothing floating over it: the slides are in the menu of its tab.
 */
export default function FrameNavigator({ storyboard = true, apiRef, apiReady, activeCanvasId, isDarkTheme = false, canEdit = true, showToast }) {
  const [board, setBoard] = useState(EMPTY_BOARD);
  const [menuOpen, setMenuOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const returnViewRef = useRef(null);
  const lockRef = useRef({ id: null, until: 0 });
  const boardRef = useRef(board);
  boardRef.current = board;
  const rootRef = useRef(null);
  const cameraRef = useRef(null);
  if (!cameraRef.current) cameraRef.current = createCameraController(apiRef);


  const refreshBoard = useCallback(() => {
    const api = apiRef.current;
    if (!api?.getSceneElements) return;
    const next = readBoard(api, lockRef.current);
    setBoard((current) => (current.signature === next.signature ? current : next));
  }, [apiRef]);

  // Track frames + the frame that owns the viewport (rAF-throttled, signature-diffed).
  useEffect(() => {
    const api = apiRef.current;
    if (!apiReady || !api?.onChange) { setBoard(EMPTY_BOARD); return undefined; }
    let raf = 0;
    const camera = cameraRef.current;
    const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; refreshBoard(); }); };
    refreshBoard();
    const unsubscribe = api.onChange(schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (typeof unsubscribe === "function") unsubscribe();
      camera.cancel();
      lockRef.current = { id: null, until: 0 };
    };
  }, [apiRef, apiReady, activeCanvasId, refreshBoard]);

  // Glide the camera to a frame; the counter shows the destination for the whole flight.
  const goToFrame = useCallback((frame, { present = false } = {}) => {
    const api = apiRef.current;
    if (!api || !frame) return;
    const state = api.getAppState();
    // Edit mode: fit into the real on-screen band between the toolbar and the contextual dock.
    const size = { width: state.width, height: state.height };
    const viewport = present ? presentViewport(frame, size) : getFrameViewport(frame, size, {
      factor: FRAME_FIT_FACTOR,
      neighbourGap: FRAME_GAP,
      heightFactor: FRAME_EDIT_HEIGHT_FACTOR,
      ...getEditInsets({
        toolbarBottom: (storyboard ? rootRef.current : document.querySelector(".canvas-tab-item.is-active"))?.getBoundingClientRect().bottom,
        windowHeight: window.innerHeight,
        offsetTop: Number(state.offsetTop) || 0,
        canvasHeight: state.height,
      }),
    });
    if (!viewport) return;
    lockRef.current = { id: frame.id, until: Infinity };
    cameraRef.current.flyTo(viewport, {
      duration: present ? PRESENT_CAMERA_DURATION_MS : CAMERA_DURATION_MS,
      onDone: (completed) => {
        lockRef.current = { id: frame.id, until: completed ? Date.now() + 80 : 0 };
        refreshBoard();
      },
    });
    refreshBoard();
  }, [apiRef, refreshBoard, storyboard]);

  const goToIndex = useCallback((index, options) => {
    const api = apiRef.current;
    if (!api) return;
    const frames = getBoardFrames(api.getSceneElements());
    const target = frames[Math.max(0, Math.min(frames.length - 1, index))];
    if (target) goToFrame(target, options);
  }, [apiRef, goToFrame]);

  const step = useCallback((delta, options) => {
    const current = boardRef.current.index < 0 ? 0 : boardRef.current.index;
    goToIndex(current + delta, options);
  }, [goToIndex]);

  const addFrame = useCallback(() => {
    const api = apiRef.current;
    if (!api || !canEdit) return;
    const all = api.getSceneElementsIncludingDeleted();
    const frames = getBoardFrames(all);
    const name = nextFrameName(frames);
    const place = storyboard ? planNewFramePlacement(frames)
      : planNextSlide(frames, all.filter((element) => !element.isDeleted).map((element) => getCommonBounds([element])));
    const created = createFrameElement({ ...place, name, order: nextFrameOrder(frames) });
    api.updateScene({
      elements: numberNewFrames([...all, created], new Set([created.id])),
      appState: { selectedElementIds: { [created.id]: true } },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    lockRef.current = { id: created.id, until: Infinity };
    requestAnimationFrame(() => {
      const fresh = getBoardFrames(api.getSceneElements()).find((frame) => frame.id === created.id) || created;
      goToFrame(fresh);
    });
    if (storyboard) showToast?.(`Added ${name}`);
    else focusCanvas(); // undo takes the slide away again
  }, [apiRef, canEdit, goToFrame, showToast, storyboard]);

  const onFirstFrame = useCallback((name) => { if (!storyboard) showToast?.(`${name} added. Press play on the tab to present it.`); }, [showToast, storyboard]);
  useFrameNumbers({ apiRef, apiReady, activeCanvasId, canEdit, onFirstFrame });

  const hasFrames = board.frames.length > 0;
  useEffect(() => {
    setPresentable(hasFrames);
    return () => setPresentable(false);
  }, [hasFrames]);
  useEffect(() => setMenuOpen(false), [activeCanvasId]);

  // Everything lives inside frames: no starting work in the gaps, strays are pulled back in.
  useFrameContainment({ apiRef, apiReady: apiReady && storyboard, activeCanvasId, canEdit, presenting, showToast });

  // A storyboard never opens empty: if the tab's scene has no frames and no content at all (a brand-new
  // board, or one whose saved scene loaded blank), seed "Frame 1" and focus it. Boards that still hold
  // other content are left alone, so a frame the user deliberately deleted is never forced back.
  useEffect(() => {
    if (!storyboard || !apiReady || !canEdit) return undefined;
    const api = apiRef.current;
    if (!api?.getSceneElements) return undefined;
    // Wait a beat: on a tab switch the saved scene is restored just after the API reports ready.
    const timer = setTimeout(() => {
      const live = api.getSceneElements() || [];
      if (getBoardFrames(live).length > 0) return;
      if (live.some((element) => !element.isDeleted)) return;
      const created = createFrameElement({ x: 0, y: 0, ...DEFAULT_FRAME_SIZE, name: "Frame 1", order: 1 });
      api.updateScene({
        elements: [...(api.getSceneElementsIncludingDeleted?.() || []), created],
        appState: { selectedElementIds: {} },
        captureUpdate: CaptureUpdateAction.NEVER, // not an undo step: undo must not remove the default frame
      });
      requestAnimationFrame(() => {
        const fresh = getBoardFrames(api.getSceneElements()).find((frame) => frame.id === created.id) || created;
        goToFrame(fresh);
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [apiRef, apiReady, canEdit, activeCanvasId, goToFrame, storyboard]);

  useOnePanel("frames", menuOpen, () => setMenuOpen(false));
  // Jump popover: close on outside press / Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setMenuOpen(false); };
    const onKeyDown = (event) => { if (event.key === "Escape") { event.stopPropagation(); setMenuOpen(false); focusCanvas(); } };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => { document.removeEventListener("pointerdown", onPointerDown, true); document.removeEventListener("keydown", onKeyDown, true); };
  }, [menuOpen]);

  const reorder = useCallback((ids) => {
    const api = apiRef.current;
    if (!api || !canEdit) return;
    api.updateScene({ elements: reorderFrames(api.getSceneElementsIncludingDeleted(), ids), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    refreshBoard();
  }, [apiRef, canEdit, refreshBoard]);

  const toggleSteps = useCallback((frame, label) => {
    const api = apiRef.current;
    if (!api || !canEdit) return;
    const on = !hasSlideSteps(frame);
    api.updateScene({ elements: withFrameData(api.getSceneElementsIncludingDeleted(), frame.id, { [SLIDE_STEPS_KEY]: on }), captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    refreshBoard();
    if (!on) { showToast?.(`${label} is shown at once`); return; }
    const steps = slideParts(withoutComments(elementsOnFrame(api.getSceneElements(), frame)).filter(({ id }) => id !== frame.id)).length;
    showToast?.(steps > 1 ? `${label} is shown in ${steps} steps, in the order you drew it` : `${label} is shown step by step once it has more than one part`);
  }, [apiRef, canEdit, refreshBoard, showToast]);

  const startPresenting = useCallback(() => {
    const api = apiRef.current;
    if (!api) return;
    const frames = getBoardFrames(api.getSceneElements());
    if (frames.length === 0) {
      showToast?.("Nothing to present yet. Press F and draw a frame around each part you want to show.");
      return;
    }
    setMenuOpen(false);
    const state = api.getAppState();
    // From the slide on screen; with all of them on screen, from the first.
    if (showsEveryFrame(frames, state)) lockRef.current = { id: frames[0].id, until: Infinity };
    refreshBoard();
    returnViewRef.current = { zoom: Number(state.zoom?.value ?? state.zoom) || 1, scrollX: state.scrollX, scrollY: state.scrollY };
    api.updateScene({ appState: { selectedElementIds: {} }, captureUpdate: CaptureUpdateAction.NEVER });
    try { document.documentElement.requestFullscreen?.()?.catch?.(() => {}); } catch { /* fullscreen is optional */ }
    setPresenting(true);
  }, [apiRef, refreshBoard, showToast]);

  useEffect(() => {
    const showSlides = () => setMenuOpen(true);
    window.addEventListener(PRESENT_EVENT, startPresenting);
    window.addEventListener(SLIDES_EVENT, showSlides);
    return () => { window.removeEventListener(PRESENT_EVENT, startPresenting); window.removeEventListener(SLIDES_EVENT, showSlides); };
  }, [startPresenting]);

  const stopPresenting = useCallback(() => {
    const view = returnViewRef.current;
    if (!view) return; // already leaving: closing fullscreen reports a second time
    returnViewRef.current = null;
    setPresenting(false);
    try { if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* ignore */ }
    window.setTimeout(() => {
      apiRef.current?.refresh?.();
      focusCanvas(); // or F would mean "fit the drawing" and not "draw a frame"
      // A storyboard goes back to the editing fit on the frame we stopped at, a canvas to where it was.
      if (storyboard) { goToIndex(boardRef.current.index, { present: false }); return; }
      lockRef.current = { id: null, until: 0 };
      cameraRef.current.flyTo(view, { onDone: refreshBoard });
    }, 120);
  }, [apiRef, goToIndex, refreshBoard, storyboard]);

  /** A closer look at the slide that is presented: it stays the current one wherever the camera is. */
  const lookAt = useCallback((frame, rect, animate) => {
    lockRef.current = { id: frame.id, until: Infinity };
    cameraRef.current.flyTo(viewOfRect(frame, rect), { duration: animate ? 280 : 0, onDone: refreshBoard });
  }, [refreshBoard]);

  const { frames, index } = board;
  const total = frames.length;
  const current = frames[index];
  const pick = (frame) => { setMenuOpen(false); goToFrame(frame); focusCanvas(); };
  const jumpList = menuOpen && total > 0 && (
    <FrameJumpList frames={frames} index={index} onReorder={canEdit ? reorder : undefined} onDropped={focusCanvas} onPick={pick} />
  );

  return (
    <>
      <FrameStage storyboard={storyboard} apiRef={apiRef} apiReady={apiReady} activeCanvasId={activeCanvasId} isDarkTheme={isDarkTheme} presenting={presenting} lockRef={lockRef} />
      {!presenting && !storyboard && menuOpen && total > 0 && (
        <div ref={rootRef} className="sk-slides" style={{ left: slidesLeft() }} data-testid="frame-slides">
          <FrameSlides apiRef={apiRef} isDarkTheme={isDarkTheme} frames={frames} index={index} onReorder={canEdit ? reorder : undefined} onToggleSteps={canEdit ? toggleSteps : undefined} onDropped={focusCanvas} onPick={pick} />
          {canEdit && (
            <button type="button" className="sk-slides-new" onClick={addFrame} title="Add a frame as large as the last one, next to it">
              <Glyph size={14}><path d="M12 5v14M5 12h14" /></Glyph>
              <span>New slide</span>
            </button>
          )}
        </div>
      )}
      {!presenting && storyboard && (
        <div ref={rootRef} className="sk-frame-nav" role="toolbar" aria-label="Frame navigator" data-testid="frame-navigator">
          <button type="button" className="sk-frame-nav-btn" onClick={() => step(-1)} disabled={index <= 0} aria-label="Previous frame" title="Previous frame">
            <Glyph><path d="m15 18-6-6 6-6" /></Glyph>
          </button>

          <span className="sk-frame-nav-counter" aria-live="polite" aria-label={total ? `Frame ${index + 1} of ${total}` : "No frames"}>
            <span className="sk-frame-nav-counter-now">{total ? String(index + 1).padStart(2, "0") : "00"}</span>
            <span className="sk-frame-nav-counter-sep" aria-hidden="true">/</span>
            <span className="sk-frame-nav-counter-total">{String(total).padStart(2, "0")}</span>
          </span>

          <button type="button" className="sk-frame-nav-btn" onClick={() => step(1)} disabled={index < 0 || index >= total - 1} aria-label="Next frame" title="Next frame">
            <Glyph><path d="m9 18 6-6-6-6" /></Glyph>
          </button>

          <span className="sk-frame-nav-divider" aria-hidden="true" />

          <div className="sk-frame-nav-picker">
            <button
              type="button"
              className="sk-frame-nav-current"
              onClick={() => setMenuOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              disabled={total === 0}
              title="Jump to frame"
            >
              <Glyph size={15}><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18" /></Glyph>
              <span className="sk-frame-nav-name">{current ? getFrameLabel(current, index) : "No frames"}</span>
              <Glyph size={13}><path d="m6 9 6 6 6-6" /></Glyph>
            </button>
            {menuOpen && jumpList}
          </div>

          <button type="button" className="sk-frame-nav-action is-add" onClick={addFrame} disabled={!canEdit} title={canEdit ? "Add a new frame" : "View-only"}>
            <Glyph size={15}><path d="M12 5v14M5 12h14" /></Glyph>
            <span>Frame</span>
          </button>
        </div>
      )}
      {presenting && (
        <FramePresenter
          apiRef={apiRef}
          isDarkTheme={isDarkTheme}
          frame={current}
          index={index}
          total={total}
          name={current ? getFrameLabel(current, index) : ""}
          onStep={(delta) => step(delta, { present: true })}
          onGoTo={(i) => goToIndex(i, { present: true })}
          onLookAt={lookAt}
          onExit={stopPresenting}
        />
      )}
    </>
  );
}

/**
 * Slide stage: a solid, grid-free surface where only the current frame is visible,
 * like a slide. Everything outside the frame is masked, so neighbours never show.
 */
function FramePresenter({ apiRef, isDarkTheme, frame, index, total, name, onStep: changeSlide, onGoTo: goToSlide, onLookAt, onExit }) {
  const [rect, setRect] = useState(null);
  const [idle, setIdle] = useState(false);
  const [tool, setTool] = useState(""); // "", "laser" or "pen"
  const laser = tool === "laser";
  const pen = tool === "pen";
  const toggleTool = (name) => setTool((now) => (now === name ? "" : name));
  const ink = useSlideInk(frame, rect);
  const { zoomed, act: zoom } = useSlideZoom({ apiRef, frame, show: (to, animate) => onLookAt(frame, to, animate) });
  const steps = useSlideSteps(apiRef, frame);
  // A key or click first goes through the parts of a slide that is shown step by step.
  // After a closer look it first shows the full slide again.
  const onGoTo = (at) => { zoom.current.left(); goToSlide(at); };
  const onStep = (delta) => {
    if (zoom.current.zoomed()) { onGoTo(index); return; }
    zoom.current.left();
    if (!steps.advance(delta)) changeSlide(delta);
  };
  const latest = useRef({ index, total, onStep, onGoTo, onExit });
  latest.current = { index, total, onStep, onGoTo, onExit, restart: steps.restart, ink, toggleTool };

  // Hide every piece of editor chrome (CSS keys off this attribute).
  useEffect(() => {
    const app = document.querySelector(".app");
    app?.setAttribute("data-frames-presenting", "true");
    return () => {
      app?.removeAttribute("data-frames-presenting");
      app?.style.removeProperty("--sk-slide-zoom");
      try { if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* ignore */ }
    };
  }, []);

  // Fit the first frame once the chrome is gone and the window has its final size.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      apiRef.current?.refresh?.(); // the canvas moved up when the title bar went
      latest.current.onGoTo(Math.max(0, latest.current.index));
    }, 140);
    return () => window.clearTimeout(timer);
  }, [apiRef]);

  // Stage mask follows the target frame's on-screen rectangle on every camera tick.
  useEffect(() => {
    const api = apiRef.current;
    if (!api?.onChange) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const target = getBoardFrames(api.getSceneElements())[latest.current.index];
      setRect(target ? getFrameScreenRect(target, api.getAppState()) : null);
      document.querySelector(".app")?.style.setProperty("--sk-slide-zoom", String(Number(api.getAppState().zoom?.value) || 1));
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    const unsubscribe = api.onChange(schedule);
    return () => { if (raf) cancelAnimationFrame(raf); if (typeof unsubscribe === "function") unsubscribe(); };
  }, [apiRef, index]);

  // Every key goes to the slides, so nothing edits the board mid-talk.
  useEffect(() => takeKeyboard((action) => {
    const { onStep: stepBy, onGoTo: goTo, onExit: exit, total: count } = latest.current;
    if (action === "first" || action === "last") latest.current.restart();
    if (action === "next") stepBy(1);
    else if (action === "back") stepBy(-1);
    else if (action === "first") goTo(0);
    else if (action === "last") goTo(count - 1);
    else if (action === "exit") exit();
    else if (action === "laser" || action === "pen") latest.current.toggleTool(action);
    else if (action === "erase") latest.current.ink.clear();
    else if (action === "undo") latest.current.ink.undo();
    else if (action === "zoom") zoom.current.toggle();
    else if (action === "in" || action === "out") zoom.current.zoomBy(action === "in" ? 1.5 : 1 / 1.5, { animate: true });
    else if (action === "full") zoom.current.zoomBy(0, { animate: true });
  }), [zoom]);

  // Leaving browser fullscreen (Esc / F11) ends the presentation; resizing re-fits.
  useEffect(() => {
    let timer = 0;
    const refit = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { apiRef.current?.refresh?.(); latest.current.onGoTo(latest.current.index); }, 160); };
    const onFullscreen = () => { if (!document.fullscreenElement) latest.current.onExit(); else refit(); };
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("resize", refit);
    return () => { window.clearTimeout(timer); document.removeEventListener("fullscreenchange", onFullscreen); window.removeEventListener("resize", refit); };
  }, [apiRef]);

  // HUD fades out when the pointer rests.
  useEffect(() => {
    let timer = 0;
    const wake = () => { setIdle(false); window.clearTimeout(timer); timer = window.setTimeout(() => setIdle(true), 2600); };
    wake();
    window.addEventListener("pointermove", wake);
    return () => { window.clearTimeout(timer); window.removeEventListener("pointermove", wake); };
  }, []);

  const shield = useSlidePointer({ pen, laser, ink, zoom, onStep });

  return (
    <div className={`sk-frame-presenter${idle ? " is-idle" : ""}`} role="dialog" aria-label="Presenting frames" data-testid="frame-presenter">
      {rect && frame && steps.stepping && <SlideSteps apiRef={apiRef} frame={frame} parts={steps.parts} shown={steps.shown} rect={rect} isDarkTheme={isDarkTheme} />}
      {rect ? (
        <>
          <div className="sk-frame-mask" style={{ left: 0, top: 0, right: 0, height: Math.max(0, rect.top) }} />
          <div className="sk-frame-mask" style={{ left: 0, right: 0, top: rect.top + rect.height, bottom: 0 }} />
          <div className="sk-frame-mask" style={{ left: 0, top: rect.top, height: rect.height, width: Math.max(0, rect.left) }} />
          <div className="sk-frame-mask" style={{ right: 0, top: rect.top, height: rect.height, left: rect.left + rect.width }} />
        </>
      ) : <div className="sk-frame-mask" style={{ inset: 0 }} />}
      {frame && <SlideInk frame={frame} rect={rect} strokes={ink.strokes} />}
      <div className={`sk-frame-shield${tool ? ` is-${tool}` : zoomed ? " is-zoomed" : ""}`} {...shield} onContextMenu={(event) => event.preventDefault()} />
      {laser && <FrameLaser />}
      <div className="sk-frame-presenter-controls" role="toolbar" aria-label="Presenter controls">
        <button type="button" className="sk-frame-nav-btn" onClick={() => onStep(-1)} disabled={index <= 0 && steps.shown <= 1} aria-label="Previous frame"><Glyph><path d="m15 18-6-6 6-6" /></Glyph></button>
        <span className="sk-frame-nav-count" aria-live="polite">{total ? formatFrameCounter(index, total) : "00/00"}</span>
        {name && <span className="sk-frame-nav-name">{name}</span>}
        {steps.stepping && <span className="sk-frame-steps-count" title="Step of this slide">{steps.shown} of {steps.total}</span>}
        <button type="button" className="sk-frame-nav-btn" onClick={() => onStep(1)} disabled={index >= total - 1 && steps.shown >= steps.total} aria-label="Next frame"><Glyph><path d="m9 18 6-6-6-6" /></Glyph></button>
        <span className="sk-frame-nav-divider" aria-hidden="true" />
        <button type="button" className="sk-frame-nav-btn is-laser" onClick={() => toggleTool("laser")} aria-pressed={laser} aria-label="Laser pointer" title="Laser pointer (L)"><Glyph><path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8Z" /><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7Z" /></Glyph></button>
        <button type="button" className="sk-frame-nav-btn is-pen" onClick={() => toggleTool("pen")} aria-pressed={pen} aria-label="Pen" title="Pen (P). Gone with the next slide"><Glyph><path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8 19l-4 1 1-4Z" /><path d="m14 7 3 3" /></Glyph></button>
        {ink.strokes.length > 0 && <button type="button" className="sk-frame-nav-btn" onClick={ink.clear} aria-label="Erase the pen" title="Erase the pen (E)"><Glyph><path d="m7 20-4-4a1.5 1.5 0 0 1 0-2L13 4a1.5 1.5 0 0 1 2 0l5 5a1.5 1.5 0 0 1 0 2l-9 9Z" /><path d="M20 20H7M8 9l7 7" /></Glyph></button>}
        <button type="button" className="sk-frame-nav-btn is-zoom" onClick={() => zoom.current.toggle({ x: window.innerWidth / 2, y: window.innerHeight / 2 })} aria-pressed={zoomed} aria-label="Zoom" title="Zoom (scroll, or Z at the pointer)"><Glyph><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M11 8.5v5M8.5 11h5" /></Glyph></button>
        <button type="button" className="sk-frame-nav-action" onClick={onExit} title="Exit presentation (Esc)"><Glyph size={14}><path d="M18 6 6 18M6 6l12 12" /></Glyph><span>Exit</span></button>
      </div>
    </div>
  );
}

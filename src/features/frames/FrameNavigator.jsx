import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import {
  FRAME_FIT_FACTOR,
  formatFrameCounter,
  getBoardFrames,
  getCurrentFrameIndex,
  getFrameLabel,
  getFrameScreenRect,
  nextFrameName,
  nextFrameOrder,
  planNewFramePlacement,
} from "./frameModel.js";
import { createFrameElement } from "./frameElements.js";
import "./frames.css";

const PRESENT_FIT_FACTOR = 0.96;
const NAV_LOCK_MS = 650; // keep the counter on the target frame while the scroll animation runs
const EMPTY = Object.freeze({ frames: [], index: -1, signature: "" });

const Glyph = ({ children, size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

function readBoard(api, lock) {
  const frames = getBoardFrames(api.getSceneElements());
  let index = getCurrentFrameIndex(frames, api.getAppState());
  if (lock.id && Date.now() < lock.until) {
    const locked = frames.findIndex((frame) => frame.id === lock.id);
    if (locked >= 0) index = locked;
  }
  const signature = `${index}|${frames.map((f) => `${f.id}:${f.name || ""}:${Math.round(f.x)},${Math.round(f.y)},${Math.round(f.width)},${Math.round(f.height)}`).join(";")}`;
  return { frames, index, signature };
}

function moveViewportToFrame(api, frame, { present = false, animate = true } = {}) {
  if (!api || !frame) return;
  const options = {
    fitToViewport: true,
    viewportZoomFactor: present ? PRESENT_FIT_FACTOR : FRAME_FIT_FACTOR,
    maxZoom: present ? 2 : 1,
    minZoom: 0.05,
    animate,
    duration: 320,
  };
  api.scrollToContent(frame, options);
}

/**
 * Floating Frames-mode dock:  [ ← ] [ 01/04 Frame name ⌄ ] [ → ] | [ + Frame ] [ Present ]
 * Only mounted for Frames tabs; Infinity / Pages / System Design never render it.
 */
export default function FrameNavigator({ apiRef, apiReady, activeCanvasId, canEdit = true, showToast }) {
  const [board, setBoard] = useState(EMPTY);
  const [menuOpen, setMenuOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const lockRef = useRef({ id: null, until: 0 });
  const boardRef = useRef(board);
  boardRef.current = board;
  const rootRef = useRef(null);

  // Track frames + the frame that owns the viewport (rAF-throttled, signature-diffed).
  useEffect(() => {
    const api = apiRef.current;
    if (!apiReady || !api?.onChange) { setBoard(EMPTY); return undefined; }
    let frame = 0;
    const refresh = () => {
      frame = 0;
      const next = readBoard(api, lockRef.current);
      setBoard((current) => (current.signature === next.signature ? current : next));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh); };
    refresh();
    const unsubscribe = api.onChange(schedule);
    return () => { if (frame) cancelAnimationFrame(frame); if (typeof unsubscribe === "function") unsubscribe(); };
  }, [apiRef, apiReady, activeCanvasId]);

  const goToFrame = useCallback((frame, options) => {
    const api = apiRef.current;
    if (!api || !frame) return;
    lockRef.current = { id: frame.id, until: Date.now() + NAV_LOCK_MS };
    moveViewportToFrame(api, frame, options);
    // Reflect the target immediately (the lock keeps it while the scroll animates).
    const next = readBoard(api, lockRef.current);
    setBoard((current) => (current.signature === next.signature ? current : next));
  }, [apiRef]);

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
    const reference = frames[boardRef.current.index] || frames[frames.length - 1];
    const placement = planNewFramePlacement(frames, reference);
    const name = nextFrameName(frames);
    const created = createFrameElement({ ...placement, name, order: nextFrameOrder(frames) });
    api.updateScene({
      elements: [...all, created],
      appState: { selectedElementIds: { [created.id]: true } },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    });
    lockRef.current = { id: created.id, until: Date.now() + NAV_LOCK_MS };
    requestAnimationFrame(() => {
      const fresh = getBoardFrames(api.getSceneElements()).find((frame) => frame.id === created.id) || created;
      goToFrame(fresh);
    });
    showToast?.(`Added ${name}`);
  }, [apiRef, canEdit, goToFrame, showToast]);

  // Dropdown: close on outside press / Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (event) => { if (!rootRef.current?.contains(event.target)) setMenuOpen(false); };
    const onKeyDown = (event) => { if (event.key === "Escape") { event.stopPropagation(); setMenuOpen(false); } };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => { document.removeEventListener("pointerdown", onPointerDown, true); document.removeEventListener("keydown", onKeyDown, true); };
  }, [menuOpen]);

  const startPresenting = useCallback(() => {
    const api = apiRef.current;
    if (!api || boardRef.current.frames.length === 0) return;
    setMenuOpen(false);
    api.updateScene({ appState: { selectedElementIds: {} }, captureUpdate: CaptureUpdateAction.NEVER });
    try { document.documentElement.requestFullscreen?.()?.catch?.(() => {}); } catch { /* fullscreen is optional */ }
    setPresenting(true);
  }, [apiRef]);

  const stopPresenting = useCallback(() => {
    setPresenting(false);
    try { if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* ignore */ }
    // Return to the editing fit (leaves room for the dock) on the frame we stopped at.
    window.setTimeout(() => goToIndex(boardRef.current.index, { present: false }), 120);
  }, [goToIndex]);

  const { frames, index } = board;
  const total = frames.length;
  const current = frames[index];
  const counter = useMemo(() => (total ? formatFrameCounter(index, total) : "00/00"), [index, total]);

  return (
    <>
      {!presenting && (
        <div ref={rootRef} className="sk-frame-nav" role="toolbar" aria-label="Frame navigator" data-testid="frame-navigator">
          <button type="button" className="sk-frame-nav-btn" onClick={() => step(-1)} disabled={index <= 0} aria-label="Previous frame" title="Previous frame">
            <Glyph><path d="m15 18-6-6 6-6" /></Glyph>
          </button>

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
              <span className="sk-frame-nav-count">{counter}</span>
              <span className="sk-frame-nav-name">{current ? getFrameLabel(current, index) : "No frames"}</span>
              <Glyph size={14}><path d="m6 9 6 6 6-6" /></Glyph>
            </button>
            {menuOpen && (
              <ul className="sk-frame-nav-menu" role="listbox" aria-label="Frames">
                {frames.map((frame, i) => (
                  <li key={frame.id} role="none">
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === index}
                      className={`sk-frame-nav-option${i === index ? " is-current" : ""}`}
                      onClick={() => { setMenuOpen(false); goToFrame(frame); }}
                    >
                      <span className="sk-frame-nav-option-index">{String(i + 1).padStart(2, "0")}</span>
                      <span className="sk-frame-nav-option-name">{getFrameLabel(frame, i)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button type="button" className="sk-frame-nav-btn" onClick={() => step(1)} disabled={index < 0 || index >= total - 1} aria-label="Next frame" title="Next frame">
            <Glyph><path d="m9 18 6-6-6-6" /></Glyph>
          </button>

          <span className="sk-frame-nav-divider" aria-hidden="true" />

          <button type="button" className="sk-frame-nav-action" onClick={addFrame} disabled={!canEdit} title={canEdit ? "Add a new frame" : "View-only"}>
            <Glyph size={14}><path d="M12 5v14M5 12h14" /></Glyph>
            <span>Frame</span>
          </button>
          <button type="button" className="sk-frame-nav-action is-primary" onClick={startPresenting} disabled={total === 0} title="Present frame by frame (Esc to exit)">
            <Glyph size={14}><path d="m7 4 13 8-13 8z" fill="currentColor" /></Glyph>
            <span>Present</span>
          </button>
        </div>
      )}
      {presenting && (
        <FramePresenter
          apiRef={apiRef}
          index={index}
          total={total}
          onStep={(delta) => step(delta, { present: true })}
          onGoTo={(i) => goToIndex(i, { present: true })}
          onExit={stopPresenting}
        />
      )}
    </>
  );
}

function FramePresenter({ apiRef, index, total, onStep, onGoTo, onExit }) {
  const [rect, setRect] = useState(null);
  const [idle, setIdle] = useState(false);
  const latest = useRef({ index, total, onStep, onGoTo, onExit });
  latest.current = { index, total, onStep, onGoTo, onExit };

  // Hide every piece of editor chrome (CSS keys off this attribute).
  useEffect(() => {
    const app = document.querySelector(".app");
    app?.setAttribute("data-frames-presenting", "true");
    return () => {
      app?.removeAttribute("data-frames-presenting");
      try { if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {}); } catch { /* ignore */ }
    };
  }, []);

  // Fit the first frame once the chrome is gone and the window has its final size.
  useEffect(() => {
    const timer = window.setTimeout(() => latest.current.onGoTo(Math.max(0, latest.current.index)), 140);
    return () => window.clearTimeout(timer);
  }, []);

  // Letterbox mask: everything outside the current frame is covered.
  useEffect(() => {
    const api = apiRef.current;
    if (!api?.onChange) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      const frames = getBoardFrames(api.getSceneElements());
      const target = frames[latest.current.index];
      setRect(target ? getFrameScreenRect(target, api.getAppState()) : null);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    const unsubscribe = api.onChange(schedule);
    return () => { if (raf) cancelAnimationFrame(raf); if (typeof unsubscribe === "function") unsubscribe(); };
  }, [apiRef, index]);

  // Keyboard control; swallow everything else so nothing edits the board mid-talk.
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.stopPropagation();
      const { onStep: step, onGoTo: goTo, onExit: exit, total: count } = latest.current;
      switch (event.key) {
        case "ArrowRight": case "ArrowDown": case "PageDown": case " ": case "Enter": event.preventDefault(); step(1); break;
        case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": event.preventDefault(); step(-1); break;
        case "Home": event.preventDefault(); goTo(0); break;
        case "End": event.preventDefault(); goTo(count - 1); break;
        case "Escape": event.preventDefault(); exit(); break;
        default: event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // Leaving browser fullscreen (Esc / F11) ends the presentation; resizing re-fits.
  useEffect(() => {
    let timer = 0;
    const refit = () => { window.clearTimeout(timer); timer = window.setTimeout(() => latest.current.onGoTo(latest.current.index), 160); };
    const onFullscreen = () => { if (!document.fullscreenElement) latest.current.onExit(); else refit(); };
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("resize", refit);
    return () => { window.clearTimeout(timer); document.removeEventListener("fullscreenchange", onFullscreen); window.removeEventListener("resize", refit); };
  }, []);

  // Controls fade out when the pointer rests.
  useEffect(() => {
    let timer = 0;
    const wake = () => { setIdle(false); window.clearTimeout(timer); timer = window.setTimeout(() => setIdle(true), 2600); };
    wake();
    window.addEventListener("pointermove", wake);
    return () => { window.clearTimeout(timer); window.removeEventListener("pointermove", wake); };
  }, []);

  const onShieldClick = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX - bounds.left < bounds.width / 3) onStep(-1); else onStep(1);
  };

  return (
    <div className={`sk-frame-presenter${idle ? " is-idle" : ""}`} role="dialog" aria-label="Presenting frames" data-testid="frame-presenter">
      {rect ? (
        <>
          <div className="sk-frame-mask" style={{ left: 0, top: 0, right: 0, height: Math.max(0, rect.top) }} />
          <div className="sk-frame-mask" style={{ left: 0, right: 0, top: rect.top + rect.height, bottom: 0 }} />
          <div className="sk-frame-mask" style={{ left: 0, top: rect.top, height: rect.height, width: Math.max(0, rect.left) }} />
          <div className="sk-frame-mask" style={{ right: 0, top: rect.top, height: rect.height, left: rect.left + rect.width }} />
        </>
      ) : <div className="sk-frame-mask" style={{ inset: 0 }} />}
      <div className="sk-frame-shield" onClick={onShieldClick} onContextMenu={(event) => event.preventDefault()} />
      <div className="sk-frame-presenter-controls">
        <button type="button" className="sk-frame-nav-btn" onClick={() => onStep(-1)} disabled={index <= 0} aria-label="Previous frame"><Glyph><path d="m15 18-6-6 6-6" /></Glyph></button>
        <span className="sk-frame-nav-count" aria-live="polite">{total ? formatFrameCounter(index, total) : "00/00"}</span>
        <button type="button" className="sk-frame-nav-btn" onClick={() => onStep(1)} disabled={index >= total - 1} aria-label="Next frame"><Glyph><path d="m9 18 6-6-6-6" /></Glyph></button>
        <span className="sk-frame-nav-divider" aria-hidden="true" />
        <button type="button" className="sk-frame-nav-action" onClick={onExit} title="Exit presentation (Esc)"><Glyph size={14}><path d="M18 6 6 18M6 6l12 12" /></Glyph><span>Exit</span></button>
      </div>
    </div>
  );
}

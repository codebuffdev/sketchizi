import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { sceneCoordsToViewportCoords, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import { TOUR_EVENT, arrowPath, boundsAround, findTours, litElements, presentSteps, resourcesOnCards, stepAbout } from "../../features/diagram-tour/tourScene.js";
import { readingTime } from "../../features/diagram-tour/tourWords.js";
import { showElements } from "../../features/canvas/showElements.js";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import "./DiagramTour.css";

/** Below this width on screen a diagram is too small to be read, and its button would only be in the way. */
const SMALLEST_FRAME = 170;
const calm = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/**
 * The keys of a running tour. The one listener is added when this module loads, ahead of the app's own shortcuts: one
 * added later would only hear "r" after it had already picked the rectangle.
 */
let tourKeys = null;
if (typeof window !== "undefined" && !window.__skTourKeys) {
  window.__skTourKeys = true;
  window.addEventListener("keydown", (event) => tourKeys?.(event), true);
}

const Glyph = ({ children }) => <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const PLAY = <path d="M5 3.4v9.2L12.4 8z" fill="currentColor" />;

/**
 * "Walk me through it": a button on every diagram made by a studio, and the tour it starts. A step dims all but the cards it
 * is about, moves the view to them and says in a sentence or two what they are. It all lies over the canvas; the drawing
 * itself is never touched, so there is nothing to undo, save or send to others.
 */
export default function DiagramTour({ api, canvasRootRef, elements }) {
  const [tour, setTour] = useState(null); // { id, steps, all: ids of every card and frame }
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const playerRef = useRef(null);
  const maskId = useId();
  const tours = useMemo(() => findTours(elements), [elements]);
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const step = tour?.steps[at];

  const showStep = useCallback((next, all) => {
    const lit = litElements(next, elementsRef.current);
    const target = boundsAround(lit) || boundsAround({ cards: elementsRef.current.filter((element) => all.has(element.id)) });
    if (target) showElements(api, target, { animate: !calm(), bottom: (playerRef.current?.offsetHeight || 150) + 44 });
  }, [api]);

  const start = useCallback(async (found) => {
    if (!found || !api) return;
    let steps = found.frame.customData?.tour;
    setFailed(false);
    if (found.kind === "kubernetes") {
      try {
        const { kubernetesTour } = await import("../../features/kubernetes-studio/kubernetesTour.js");
        steps = kubernetesTour(resourcesOnCards(elementsRef.current));
      } catch { setFailed(true); return; }
    }
    const present = presentSteps(steps || [], elementsRef.current);
    if (!present.length) return;
    api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {} }, captureUpdate: "NEVER" });
    setTour({ id: found.id, steps: present, all: new Set([found.id, ...present.flatMap((item) => item.show)]) });
    setAt(0);
    setPlaying(true);
  }, [api]);
  const stop = useCallback(() => { setTour(null); setPlaying(false); }, []);
  /** Ends the tour with the whole diagram in view again. */
  const close = useCallback(() => {
    const bounds = tour && boundsAround({ cards: elementsRef.current.filter((element) => tour.all.has(element.id)) });
    if (bounds) showElements(api, bounds, { animate: !calm(), top: 116 });
    stop();
  }, [api, stop, tour]);
  const closeRef = useRef(close);
  closeRef.current = close;
  /** Going somewhere by hand stops the clock. */
  const go = useCallback((index) => { setPlaying(false); setAt((now) => Math.max(0, Math.min((tour?.steps.length || 1) - 1, typeof index === "function" ? index(now) : index))); }, [tour]);
  const last = tour ? at >= tour.steps.length - 1 : false;
  const toggle = useCallback(() => { if (!playing && last) setAt(0); setPlaying(!playing); }, [last, playing]);

  useEffect(() => { if (tour && step) showStep(step, tour.all); }, [tour, step, showStep]);
  useEffect(() => {
    if (!playing || !step) return undefined;
    const timer = window.setTimeout(() => { if (last) setPlaying(false); else setAt((now) => now + 1); }, readingTime(step.text));
    return () => window.clearTimeout(timer);
  }, [last, playing, step]);
  // The diagram was deleted, or another tab is open.
  useEffect(() => { if (tour && !tours.some((found) => found.id === tour.id)) stop(); }, [stop, tour, tours]);

  useEffect(() => {
    // The diagram in the middle of the screen, when there are several.
    const nearest = () => {
      const state = api?.getAppState?.();
      if (!state || !tours.length) return;
      const x = state.width / 2 / state.zoom.value - state.scrollX;
      const y = state.height / 2 / state.zoom.value - state.scrollY;
      const away = ({ frame }) => Math.hypot(Math.max(frame.x - x, 0, x - frame.x - frame.width), Math.max(frame.y - y, 0, y - frame.y - frame.height));
      start([...tours].sort((a, b) => away(a) - away(b))[0]);
    };
    window.addEventListener(TOUR_EVENT, nearest);
    return () => window.removeEventListener(TOUR_EVENT, nearest);
  }, [api, start, tours]);

  // The veil lies over the canvas: it passes on the wheel, and moves the view when it is dragged.
  const veilRef = useRef(null);
  const dragRef = useRef(null);
  const running = Boolean(tour);
  useEffect(() => {
    const veil = veilRef.current;
    if (!running || !veil) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      event.stopPropagation();
      setPlaying(false);
      canvasRootRef.current?.querySelector("canvas.interactive")?.dispatchEvent(new WheelEvent("wheel", event));
    };
    veil.addEventListener("wheel", onWheel, { passive: false });
    return () => veil.removeEventListener("wheel", onWheel);
  }, [canvasRootRef, running]);
  const dragStart = (event) => {
    event.stopPropagation();
    if (!event.isPrimary) return;
    const { scrollX, scrollY, zoom } = api.getAppState();
    dragRef.current = { x: event.clientX, y: event.clientY, scrollX, scrollY, zoom: zoom.value, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const dragMove = (event) => {
    const drag = dragRef.current;
    if (!drag || !event.isPrimary || !event.buttons) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    setPlaying(false);
    api.updateScene({ appState: { scrollX: drag.scrollX + dx / drag.zoom, scrollY: drag.scrollY + dy / drag.zoom }, captureUpdate: "NEVER" });
  };
  useEffect(() => {
    if (!running) return undefined;
    document.documentElement.dataset.skTour = "true"; // the docks make room, see DiagramTour.css
    playerRef.current?.focus({ preventScroll: true });
    const release = closeOnEscape(() => closeRef.current());
    return () => { delete document.documentElement.dataset.skTour; release(); };
  }, [running]);
  useEffect(() => {
    if (!running) return undefined;
    const onKey = (event) => {
      const player = playerRef.current;
      const onButton = player?.contains(event.target) && event.target !== player;
      // Menus and dialogs that are open keep their own keys.
      if (event.ctrlKey || event.metaKey || event.altKey || !(event.target === document.body || onButton || player?.closest(".excalidraw")?.contains(event.target))) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") go((now) => now + (event.key === "ArrowRight" ? 1 : -1));
      else if (event.key === " " && !onButton) toggle();
      else if (event.key === "Tab" || event.key === "Escape" || (onButton && [" ", "Enter"].includes(event.key))) return;
      // Nothing reaches the drawing tools while the tour covers the canvas.
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    tourKeys = onKey;
    return () => { tourKeys = null; };
  }, [go, running, toggle]);

  const state = api?.getAppState?.();
  const container = tours.length || tour ? canvasRootRef.current?.querySelector(":scope > .excalidraw") : null;
  if (!container || !state) return null;
  const bounds = container.getBoundingClientRect();
  const origin = [bounds.left + container.clientLeft, bounds.top + container.clientTop];
  const zoom = state.zoom.value;
  const place = (sceneX, sceneY) => { const { x, y } = sceneCoordsToViewportCoords({ sceneX, sceneY }, state); return [Math.round((x - origin[0]) * 10) / 10, Math.round((y - origin[1]) * 10) / 10]; };

  if (!tour || !step) {
    const buttons = tours.map((found) => {
      const [left, frameTop] = place(found.frame.x, found.frame.y);
      const width = found.frame.width * zoom;
      const below = frameTop + found.frame.height * zoom + 8;
      // Over the diagram, or under it when the top bar is in the way there.
      const top = frameTop > 96 ? frameTop - 38 : below;
      const visible = width >= SMALLEST_FRAME && top > 58 && top < container.clientHeight - 34 && left + width > 0 && left < container.clientWidth;
      return visible ? { found, left: Math.max(8, left), top } : null;
    }).filter(Boolean);
    return createPortal(<div className="sk-tour-buttons">{buttons.map(({ found, left, top }) => (
      <button key={found.id} type="button" className="sk-tour-start" style={{ left, top }} onPointerDown={(event) => event.stopPropagation()} onClick={() => start(found)}>
        <Glyph>{PLAY}</Glyph>{failed ? "Could not load. Try again" : "Walk me through it"}
      </button>
    ))}</div>, container);
  }

  const { cards, arrows } = litElements(step, elements);
  const rect = (card, room) => { const [x, y] = place(card.x, card.y); return { x: x - room, y: y - room, width: card.width * zoom + room * 2, height: card.height * zoom + room * 2, rx: 14 * zoom + room }; };
  const paths = arrows.map((arrow) => ({ id: arrow.id, color: arrow.strokeColor, d: arrowPath(arrow, place, 16 * zoom) }));
  const openCard = (event) => {
    if (dragRef.current?.moved) return;
    const { x, y } = viewportCoordsToSceneCoords(event, state);
    const card = elements.find((element) => tour.all.has(element.id) && element.id !== tour.id && x >= element.x && x <= element.x + element.width && y >= element.y && y <= element.y + element.height);
    const index = card ? stepAbout(tour.steps, card.id) : -1;
    if (index >= 0) go(index);
  };
  const dark = container.classList.contains("theme--dark");
  return createPortal(
    <div className={dark ? "sk-tour is-dark" : "sk-tour"}>
      <svg ref={veilRef} className="sk-tour-veil" width="100%" height="100%" aria-hidden="true" onPointerDown={dragStart} onPointerMove={dragMove} onClick={openCard}>
        {!step.whole && <>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="#fff" />
            {paths.map((path) => <path key={path.id} d={path.d} fill="none" stroke="#000" strokeWidth={Math.max(10, 24 * zoom)} />)}
            {cards.map((card) => <rect key={card.id} {...rect(card, 3)} fill="#000" />)}
          </mask>
          <rect className="sk-tour-dim" width="100%" height="100%" mask={`url(#${maskId})`} />
          {paths.map((path) => <path key={path.id} className="sk-tour-flow" d={path.d} />)}
          {!step.group && cards[0] && cards[0].id === step.show[0] && <rect className="sk-tour-ring" {...rect(cards[0], 3)} />}
        </>}
      </svg>
      <section ref={playerRef} className="sk-tour-player" role="region" aria-label="Diagram tour" tabIndex={-1} onPointerDown={(event) => event.stopPropagation()}
        // After a click the keys belong to the tour again, so that Space does not press the same button once more.
        onClick={(event) => { if (event.detail) playerRef.current?.focus({ preventScroll: true }); }}>
        <div className="sk-tour-progress"><i style={{ width: `${((at + 1) / tour.steps.length) * 100}%` }} /></div>
        <button type="button" className="sk-tour-close" onClick={close} aria-label="Close the tour" title="Close (Esc)"><Glyph><path d="m4 4 8 8M12 4l-8 8" /></Glyph></button>
        <div className="sk-tour-words" aria-live="polite">
          <small>{step.kicker}</small>
          <h2>{step.title}</h2>
          <p>{step.text}</p>
        </div>
        <div className="sk-tour-controls">
          <span>{at + 1} of {tour.steps.length}</span>
          <button type="button" onClick={() => go(at - 1)} disabled={at === 0} aria-label="Previous step" title="Previous (←)"><Glyph><path d="M10 3.5 5.5 8l4.5 4.5" /></Glyph></button>
          <button type="button" className="is-main" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title={`${playing ? "Pause" : "Play"} (Space)`}><Glyph>{playing ? <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2.4" /> : PLAY}</Glyph></button>
          <button type="button" onClick={() => go(at + 1)} disabled={last} aria-label="Next step" title="Next (→)"><Glyph><path d="M6 3.5 10.5 8 6 12.5" /></Glyph></button>
        </div>
      </section>
    </div>,
    container,
  );
}

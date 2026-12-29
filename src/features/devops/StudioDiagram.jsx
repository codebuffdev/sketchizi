import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const LARGEST = 2, SMALLEST = 0.1, READABLE = 0.45;
const clamp = (zoom) => Math.max(SMALLEST, Math.min(LARGEST, zoom));

/**
 * The diagram of a studio, drawn from the text while it is written. `build` is what draws it, a new one for each text and
 * null as long as the text cannot be drawn: the last drawing stays then. A click on a card gives `onSelect(id)`;
 * `nameOf(id)` and `problemOf(id)` say what it is called and whether something is wrong with it.
 */
export default function StudioDiagram({ build, selected = "", onSelect, nameOf, problemOf, empty }) {
  const [drawing, setDrawing] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(null); // null: as large as fits
  const [room, setRoom] = useState(null); // { width, height } of the pane
  const paneRef = useRef(null), pictureRef = useRef(null), dragRef = useRef(null), drawnRef = useRef(false);

  useEffect(() => {
    if (!build) return undefined;
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const { drawStudioPreview } = await import("./studioPreview.js");
        const next = await drawStudioPreview(build, { dark: Boolean(paneRef.current?.closest(".theme-dark")) });
        if (!current) return;
        drawnRef.current = true;
        setDrawing(next);
        setFailed(false);
      } catch { if (current) setFailed(true); }
    }, drawnRef.current ? 250 : 0); // not for every letter
    return () => { current = false; window.clearTimeout(timer); };
  }, [build]);

  useLayoutEffect(() => {
    if (!drawing) return;
    drawing.svg.setAttribute("width", "100%");
    drawing.svg.setAttribute("height", "100%");
    pictureRef.current.replaceChildren(drawing.svg);
  }, [drawing]);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    const measure = () => setRoom({ width: pane.clientWidth, height: pane.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  const fits = drawing && room ? Math.min(1, Math.max(Math.min(READABLE, room.width / drawing.width), Math.min(room.width / drawing.width, room.height / drawing.height))) : 1;
  const shown = zoom ?? fits;
  const shownRef = useRef(shown);
  shownRef.current = shown;
  /** Zooms around a point of the pane, its middle when none is given. */
  const zoomTo = useCallback((next, at) => {
    const pane = paneRef.current;
    const point = at || { x: pane.clientWidth / 2, y: pane.clientHeight / 2 };
    const ratio = clamp(next) / shownRef.current;
    const [left, top] = [(pane.scrollLeft + point.x) * ratio - point.x, (pane.scrollTop + point.y) * ratio - point.y];
    setZoom(clamp(next));
    requestAnimationFrame(() => pane.scrollTo(left, top));
  }, []);
  useEffect(() => {
    const pane = paneRef.current;
    const onWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return; // the wheel alone scrolls
      event.preventDefault();
      const box = pane.getBoundingClientRect();
      zoomTo(shownRef.current * Math.exp(-event.deltaY / 300), { x: event.clientX - box.left, y: event.clientY - box.top });
    };
    pane.addEventListener("wheel", onWheel, { passive: false });
    return () => pane.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  // Dragging with the mouse moves the drawing, also from a card; fingers scroll by themselves.
  const onPointerDown = (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    dragRef.current = { x: event.clientX, y: event.clientY, left: paneRef.current.scrollLeft, top: paneRef.current.scrollTop, moved: false };
  };
  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag || !event.buttons) return;
    const [dx, dy] = [event.clientX - drag.x, event.clientY - drag.y];
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    paneRef.current.scrollTo(drag.left - dx, drag.top - dy);
  };
  const onClickCapture = (event) => { if (dragRef.current?.moved) { event.stopPropagation(); event.preventDefault(); } dragRef.current = null; };

  return (
    <div className="devops-diagram">
      <div ref={paneRef} className="devops-diagram-pane" role="group" aria-label="Diagram" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onClickCapture={onClickCapture}>
        {drawing && <div className={`devops-diagram-paper${build ? "" : " is-old"}`} style={{ width: drawing.width * shown, height: drawing.height * shown }}>
          <div ref={pictureRef} className="devops-diagram-picture" aria-hidden="true" />
          {drawing.cards.map((card) => {
            const problem = problemOf?.(card.id);
            return <button type="button" key={card.id} className={problem ? `has-${problem}` : undefined} aria-pressed={selected === card.id} onClick={() => onSelect(card.id)}
              aria-label={`${nameOf(card.id)}${problem ? ", has a problem" : ""}`} title="Show in the text"
              style={{ left: card.x * shown, top: card.y * shown, width: card.width * shown, height: card.height * shown }} />;
          })}
        </div>}
        {!drawing && <p className="devops-diagram-note" role="status">{failed ? "The diagram could not be loaded. Check your connection." : build ? "Drawing…" : empty}</p>}
      </div>
      {drawing && <div className="devops-diagram-zoom" role="group" aria-label="Diagram size">
        <button type="button" onClick={() => zoomTo(shown / 1.25)} aria-label="Smaller">−</button>
        <output>{Math.round(shown * 100)}%</output>
        <button type="button" onClick={() => zoomTo(shown * 1.25)} aria-label="Larger">+</button>
        <button type="button" onClick={() => setZoom(null)} disabled={zoom === null}>Fit</button>
      </div>}
    </div>
  );
}

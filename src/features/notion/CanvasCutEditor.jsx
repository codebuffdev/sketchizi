import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction } from "@excalidraw/excalidraw";
import { MAX_CUTS, MIN_CUT, autoCuts, cutNames, dragCut, mapArea, moveCut, orderCuts, outsideCuts, settleCuts, touchCut } from "./canvasCuts.js";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const Icon = ({ d }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;

/**
 * The numbered rectangles on the canvas that say how it is divided for Notion. Drag one to move it, its edges to resize it,
 * click its number to give it another place in the order. Others that get covered join it, and the numbers close up. The canvas itself cannot be changed meanwhile, only looked around on.
 */
export default function CanvasCutEditor({ api, elements, cuts: initial, onDone, onCancel }) {
  const [all, setAll] = useState(initial); // also the covered ones, which return when they are uncovered
  const cuts = useMemo(() => settleCuts(all, elements), [all, elements]);
  const [selected, setSelected] = useState(null);
  const [numbering, setNumbering] = useState(null); // the cut whose number is being typed
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState(null);
  const layerRef = useRef(null);
  const gesture = useRef(null);
  const history = useRef([]);
  const nextId = useRef(1);

  const readView = useCallback(() => {
    const state = api.getAppState();
    setView({ x: state.scrollX, y: state.scrollY, zoom: state.zoom.value, left: state.offsetLeft, top: state.offsetTop });
  }, [api]);
  const look = useCallback((next) => {
    api.updateScene({ appState: { scrollX: next.x, scrollY: next.y, zoom: { value: next.zoom } }, captureUpdate: CaptureUpdateAction.NEVER });
    setView((now) => ({ ...now, ...next }));
  }, [api]);

  // Show everything while dividing, and give the person their own view back after.
  useLayoutEffect(() => {
    const before = api.getAppState();
    const area = mapArea(initial, elements);
    const [width, height] = [before.width - 48, before.height - 150];
    const zoom = clamp(Math.min(width / area.w, height / area.h), 0.1, 1);
    const own = { scrollX: before.scrollX, scrollY: before.scrollY, zoom: { value: before.zoom.value } };
    api.updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {}, editingGroupId: null }, captureUpdate: CaptureUpdateAction.NEVER });
    setView({ left: before.offsetLeft, top: before.offsetTop });
    look({ zoom, x: (before.width / zoom - area.w) / 2 - area.x, y: 62 / zoom - area.y + Math.max(0, (height / zoom - area.h) / 2) });
    document.documentElement.dataset.canvasCuts = "true";
    const stop = api.onScrollChange?.(() => requestAnimationFrame(readView));
    window.addEventListener("resize", readView);
    return () => {
      stop?.();
      window.removeEventListener("resize", readView);
      delete document.documentElement.dataset.canvasCuts;
      api.updateScene({ appState: own, captureUpdate: CaptureUpdateAction.NEVER });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when it opens

  const change = useCallback((next) => setAll((now) => {
    const value = typeof next === "function" ? next(now) : next;
    if (value !== now) history.current = [...history.current.slice(-49), now];
    return value;
  }), []);
  const remove = useCallback((id) => { if (cuts.length > 1) change(cuts.filter((c) => c.id !== id)); setSelected(null); }, [change, cuts]);
  const divide = (count) => {
    const next = autoCuts(elements, count ? { count } : {});
    if (next.length && (!count || next.length === count)) { change(next); setSelected(null); }
  };
  const renumber = (id, text) => {
    setNumbering(null);
    const to = parseInt(text, 10);
    if (Number.isFinite(to)) {
      const from = cuts.findIndex((c) => c.id === id);
      if (from >= 0 && to - 1 !== from) change(orderCuts(all, moveCut(cuts, from, to - 1)));
    }
  };

  /* ---- keys: none of them reaches the canvas ---- */
  const keysRef = useRef(null);
  keysRef.current = (event) => {
    event.stopImmediatePropagation();
    const field = event.target instanceof HTMLInputElement ? event.target : null;
    if (event.key === "Escape") {
      event.preventDefault();
      if (field) setNumbering(null); else if (adding) setAdding(false); else onCancel();
    } else if (event.key === "Enter") {
      if (field) { event.preventDefault(); renumber(numbering, field.value); } else if (event.target?.tagName !== "BUTTON") { event.preventDefault(); onDone(cuts); }
    } else if (!field && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      if (selected) remove(selected);
    } else if (!field && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      const last = history.current.pop();
      if (last) { setAll(last); setSelected(null); }
    }
  };
  useEffect(() => {
    const onKey = (event) => keysRef.current(event);
    window.addEventListener("keydown", onKey, true);
    layerRef.current?.focus({ preventScroll: true });
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  /* ---- looking around ---- */
  const wheelRef = useRef(null);
  wheelRef.current = (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const zoom = clamp(view.zoom * Math.exp(-clamp(event.deltaY, -60, 60) / 200), 0.1, 4);
      const [px, py] = [event.clientX - view.left, event.clientY - view.top];
      look({ zoom, x: view.x + px / zoom - px / view.zoom, y: view.y + py / zoom - py / view.zoom });
    } else {
      const [dx, dy] = event.shiftKey && !event.deltaX ? [event.deltaY, 0] : [event.deltaX, event.deltaY];
      look({ zoom: view.zoom, x: view.x - dx / view.zoom, y: view.y - dy / view.zoom });
    }
  };
  useEffect(() => {
    const layer = layerRef.current;
    const onWheel = (event) => wheelRef.current(event);
    layer.addEventListener("wheel", onWheel, { passive: false });
    return () => layer.removeEventListener("wheel", onWheel);
  }, []);

  /* ---- dragging ---- */
  const toScene = (event) => ({ x: (event.clientX - view.left) / view.zoom - view.x, y: (event.clientY - view.top) / view.zoom - view.y });
  const begin = (event, what) => {
    if (event.button > 0 || gesture.current) return;
    event.stopPropagation();
    event.preventDefault(); // no text selection, and the number field closes by itself below
    if (numbering) document.activeElement?.blur?.();
    layerRef.current.setPointerCapture(event.pointerId);
    gesture.current = { ...what, pointer: event.pointerId, from: toScene(event), client: [event.clientX, event.clientY], view, before: all, cut: cuts.find((c) => c.id === what.id) };
  };
  const move = (event) => {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    const dx = (event.clientX - g.client[0]) / g.view.zoom, dy = (event.clientY - g.client[1]) / g.view.zoom;
    if (!g.moved && Math.hypot(event.clientX - g.client[0], event.clientY - g.client[1]) < 3) return;
    g.moved = true;
    if (g.kind === "look") look({ zoom: g.view.zoom, x: g.view.x + dx, y: g.view.y + dy });
    else if (g.kind === "cut") setAll(touchCut(g.before, dragCut(g.cut, g.handle, dx, dy)));
    else setAll(touchCut(g.before, { id: g.id, x: Math.min(g.from.x, g.from.x + dx), y: Math.min(g.from.y, g.from.y + dy), w: Math.abs(dx), h: Math.abs(dy) }));
  };
  const end = (event) => {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    gesture.current = null;
    if (g.kind === "look") { if (!g.moved) setSelected(null); return; }
    if (g.kind === "add") {
      const made = cuts.find((c) => c.id === g.id);
      if (event.type === "pointercancel" || !made || made.w < MIN_CUT || made.h < MIN_CUT) { setAll(g.before); return; }
      setSelected(g.id); setAdding(false);
    } else if (event.type === "pointercancel") { setAll(g.before); return; }
    if (g.moved) history.current = [...history.current.slice(-49), g.before];
  };
  const onBackground = (event) => {
    if (adding && event.button === 0) begin(event, { kind: "add", id: `mine-${nextId.current++}-${Math.round(performance.now())}` });
    else begin(event, { kind: "look" });
  };

  const names = useMemo(() => cutNames(cuts, elements), [cuts, elements]);
  const outside = useMemo(() => outsideCuts(cuts, elements), [cuts, elements]);
  const host = document.querySelector(".app") || document.body;
  return createPortal(
    <div ref={layerRef} className={`cuts-layer${adding ? " is-adding" : ""}`} role="dialog" aria-label="Divide the canvas into images" tabIndex={-1}
      onPointerDown={onBackground} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onContextMenu={(event) => event.preventDefault()}>
      {view?.zoom && cuts.map((cut, index) => {
        const active = cut.id === selected;
        return (
          <div key={cut.id} className={`cuts-rect${active ? " is-selected" : ""}`} data-cut={index + 1}
            style={{ left: (cut.x + view.x) * view.zoom + view.left, top: (cut.y + view.y) * view.zoom + view.top, width: cut.w * view.zoom, height: cut.h * view.zoom }}
            onPointerDown={(event) => { if (adding || event.button > 0) return; setSelected(cut.id); begin(event, { kind: "cut", id: cut.id, handle: "" }); }}>
            <div className="cuts-head">
              {numbering === cut.id
                ? <input className="cuts-number" autoFocus inputMode="numeric" defaultValue={index + 1} aria-label={`New place of image ${index + 1}`} onFocus={(event) => event.target.select()}
                    onPointerDown={(event) => event.stopPropagation()} onBlur={(event) => renumber(cut.id, event.target.value)} />
                : <button type="button" className="cuts-number" title="Change the order" aria-label={`Image ${index + 1}, change its place`} onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => { setSelected(cut.id); setNumbering(cut.id); }}>{index + 1}</button>}
              <span>{cut.w * view.zoom >= 110 ? names[index] : ""}</span>
              {active && cuts.length > 1 && <button type="button" className="cuts-remove" title="Remove (Delete)" aria-label={`Remove image ${index + 1}`} onPointerDown={(event) => event.stopPropagation()} onClick={() => remove(cut.id)}><Icon d="m5.5 5.5 9 9m0-9-9 9" /></button>}
            </div>
            {HANDLES.map((handle) => <i key={handle} data-handle={handle} onPointerDown={(event) => { if (adding) return; setSelected(cut.id); begin(event, { kind: "cut", id: cut.id, handle }); }} />)}
          </div>
        );
      })}
      <div className="cuts-bar" role="toolbar" aria-label="Divide the canvas" onPointerDown={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => divide(0)} title="Let Sketchizi divide it again"><Icon d="M3 5h14v10H3zM10 5v10M3 10h14" /><span>Divide again</span></button>
        <div className="cuts-count">
          <button type="button" aria-label="Fewer images" disabled={cuts.length <= 2} onClick={() => divide(cuts.length - 1)}>−</button>
          <output>{cuts.length} {cuts.length === 1 ? "image" : "images"}</output>
          <button type="button" aria-label="More images" disabled={cuts.length >= MAX_CUTS} onClick={() => divide(cuts.length + 1)}>+</button>
        </div>
        <button type="button" aria-pressed={adding} disabled={cuts.length >= MAX_CUTS} onClick={() => setAdding((on) => !on)} title="Draw a rectangle"><Icon d="M3 5h14v10H3zM10 8v4M8 10h4" /><span>Rectangle</span></button>
        <hr />
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="button" className="is-main" onClick={() => onDone(cuts)}>Done</button>
      </div>
      {(outside > 0 || adding) && <p className="cuts-note" role="status">{adding ? "Drag a rectangle around the part you want" : `${outside} ${outside === 1 ? "thing is" : "things are"} outside the rectangles`}</p>}
    </div>, host);
}

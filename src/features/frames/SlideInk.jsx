import { useEffect, useRef, useState } from "react";

const WIDTH = 4; // px on the screen when it is drawn
const n = (value) => Math.round(value * 100) / 100;

/** A smooth line through the points; one point is a dot. */
export function inkPath(points) {
  const [first, ...rest] = points;
  if (!first) return "";
  if (!rest.length) return `M${n(first.x)} ${n(first.y)}h0.01`;
  let path = `M${n(first.x)} ${n(first.y)}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [at, next] = [points[i], points[i + 1]];
    path += `Q${n(at.x)} ${n(at.y)} ${n((at.x + next.x) / 2)} ${n((at.y + next.y) / 2)}`;
  }
  return `${path}L${n(points.at(-1).x)} ${n(points.at(-1).y)}`;
}

/** What is drawn on the slide with the pen. It lives only here: not in the drawing, and gone with the next slide. */
export function useSlideInk(frame, rect) {
  const [strokes, setStrokes] = useState([]);
  const drawing = useRef(false);
  const id = frame?.id;
  useEffect(() => { drawing.current = false; setStrokes([]); }, [id]);
  const at = (event) => ({ x: ((event.clientX - rect.left) / rect.width) * frame.width, y: ((event.clientY - rect.top) / rect.height) * frame.height });
  return {
    strokes,
    start: (event) => {
      if (!rect || !frame) return;
      drawing.current = true;
      setStrokes((all) => [...all, { width: (WIDTH * frame.width) / rect.width, points: [at(event)] }]);
    },
    draw: (event) => {
      if (!drawing.current || !rect) return;
      const all = event.nativeEvent?.getCoalescedEvents?.() || [];
      const added = (all.length ? all : [event]).map(at);
      setStrokes((list) => {
        const last = list.at(-1);
        if (!last) return list;
        const points = [...last.points];
        for (const point of added) if (Math.hypot(point.x - points.at(-1).x, point.y - points.at(-1).y) > last.width * 0.4) points.push(point);
        return [...list.slice(0, -1), { ...last, points }];
      });
    },
    end: () => { drawing.current = false; },
    cancel: () => { if (drawing.current) { drawing.current = false; setStrokes((all) => all.slice(0, -1)); } },
    undo: () => setStrokes((all) => all.slice(0, -1)),
    clear: () => setStrokes([]),
  };
}

export default function SlideInk({ frame, rect, strokes }) {
  if (!strokes.length || !rect) return null;
  return (
    <svg className="sk-slide-ink" data-testid="slide-ink" aria-hidden="true" viewBox={`0 0 ${frame.width} ${frame.height}`} preserveAspectRatio="none" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
      {strokes.map((stroke, i) => <path key={i} d={inkPath(stroke.points)} strokeWidth={stroke.width} />)}
    </svg>
  );
}

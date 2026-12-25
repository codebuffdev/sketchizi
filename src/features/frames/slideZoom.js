// Looking closer at a slide while presenting. Rectangles are the slide on the canvas in px: { left, top, width, height }.
import { presentViewport } from "./frameModel.js";

export const SLIDE_MAX_ZOOM = 8; // times the full slide
const CANVAS_MAX_ZOOM = 30;

export const rectOfView = (frame, view) => ({
  left: (frame.x + view.scrollX) * view.zoom, top: (frame.y + view.scrollY) * view.zoom, width: frame.width * view.zoom, height: frame.height * view.zoom,
});
export const viewOfRect = (frame, rect) => {
  const zoom = rect.width / frame.width;
  return { zoom, scrollX: rect.left / zoom - frame.x, scrollY: rect.top / zoom - frame.y };
};
export const fullSlide = (frame, size) => rectOfView(frame, presentViewport(frame, size));

/** The slide never leaves more room beside it than the full slide does. */
function keepInView(rect, full, size) {
  const place = (at, length, margin, room) => (length <= room - 2 * margin + 0.5 ? (room - length) / 2 : Math.min(margin, Math.max(room - length - margin, at)));
  return { ...rect, left: place(rect.left, rect.width, full.left, size.width), top: place(rect.top, rect.height, full.top, size.height) };
}

/** `rect` zoomed by `factor` around `point`, between the full slide and the closest look. */
export function zoomSlide(rect, factor, point, { frame, full, size }) {
  const most = Math.max(full.width, Math.min(full.width * SLIDE_MAX_ZOOM, frame.width * CANVAS_MAX_ZOOM));
  const width = Math.min(most, Math.max(full.width, rect.width * factor));
  const k = width / rect.width;
  return keepInView({ left: point.x - (point.x - rect.left) * k, top: point.y - (point.y - rect.top) * k, width, height: rect.height * k }, full, size);
}

export const moveSlide = (rect, dx, dy, { full, size }) => keepInView({ ...rect, left: rect.left + dx, top: rect.top + dy }, full, size);

export const isFull = (rect, full) => rect.width <= full.width * 1.01;

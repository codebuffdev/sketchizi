// Where a template goes on a canvas that already has a drawing. Pure; boxes are [left, top, right, bottom].

export const OPEN_TEMPLATES_EVENT = "sketchizi:open-templates";
const GAP = 120;
const CLEAR = 40; // room to what is drawn around the place that is being looked at
const overlap = (a, b, room) => a[0] - room < b[2] && a[2] + room > b[0] && a[1] - room < b[3] && a[3] + room > b[1];

/**
 * How far to move the template, [dx, dy]: to the middle of what is being looked at (`center`) when that is free, otherwise to
 * the right of the whole drawing or under it, whichever keeps everything closer together. It never lands on something drawn.
 */
export function offsetForTemplate(template, drawn, center) {
  const [width, height] = [template[2] - template[0], template[3] - template[1]];
  const to = (x, y) => [x - template[0], y - template[1]];
  const [x, y] = [center.x - width / 2, center.y - height / 2];
  if (!drawn.some((box) => overlap([x, y, x + width, y + height], box, CLEAR))) return to(x, y);
  const [left, top] = [0, 1].map((side) => Math.min(...drawn.map((box) => box[side])));
  const [right, bottom] = [2, 3].map((side) => Math.max(...drawn.map((box) => box[side])));
  const size = (wide, high) => Math.max(wide / 1.6, high); // a screen is wider than high
  const beside = size(right - left + GAP + width, Math.max(bottom - top, height));
  const under = size(Math.max(right - left, width), bottom - top + GAP + height);
  return beside <= under ? to(right + GAP, top) : to(left, bottom + GAP);
}

/** The middle of the visible part of the canvas, in canvas coordinates. */
export const middleOfView = ({ scrollX, scrollY, width, height, zoom }) => ({ x: width / 2 / zoom.value - scrollX, y: height / 2 / zoom.value - scrollY });

/** The view settings that select all of `elements`, so that they can be dragged to their place at once. */
export const selectionOf = (elements) => ({
  selectedElementIds: Object.fromEntries(elements.filter((element) => !element.containerId).map((element) => [element.id, true])),
  selectedGroupIds: Object.fromEntries(elements.flatMap((element) => element.groupIds?.slice(-1) || []).map((id) => [id, true])),
});

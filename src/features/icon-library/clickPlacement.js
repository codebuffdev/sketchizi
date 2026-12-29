// Click-to-place for the Icon Library: icons land side by side in the part of the canvas that can be seen.
// Dragging keeps the exact pointer position and does not come through here.
// Pure (no DOM); every box is { x, y, width, height } in one coordinate system.

export const SPOT_GAP = 24;
// Never treat a sliver of canvas as "the open workspace"; below this size
// (e.g. a full-width sheet on a phone) fall back to the whole canvas.
export const MIN_VISIBLE_CANVAS_WIDTH = 160;

/**
 * The part of the canvas (client pixels) that the open Icon Library does not cover: beside it, or above it when it is
 * a sheet over the full width.
 * @param {{left:number,right:number,top:number,bottom:number}} canvasRect
 * @param {{left:number,right:number,top:number,bottom:number}|null} panelRect
 */
export function getVisibleCanvasRect(canvasRect, panelRect, minSize = MIN_VISIBLE_CANVAS_WIDTH) {
  const { left, right, top, bottom } = canvasRect;
  const visible = { left, right, top, bottom };
  const covers = panelRect && panelRect.right > panelRect.left && panelRect.bottom > panelRect.top
    && panelRect.right > left && panelRect.left < right && panelRect.bottom > top && panelRect.top < bottom;
  if (!covers) return visible;
  if (right - panelRect.right >= minSize) visible.left = Math.max(left, panelRect.right);
  else if (panelRect.top - top >= minSize) visible.bottom = panelRect.top;
  return visible;
}

const touches = (a, b, gap) => a.x < b.x + b.width + gap && a.x + a.width + gap > b.x && a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;
const contains = (outer, inner) => outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
const isRoomy = (box, size) => box.width >= size.width * 2 && box.height >= size.height * 2;

/**
 * The next free spot for something of `size`: right after the previous one, else in the middle of what is visible;
 * then on to the right, and in rows below. A big box around the spot (a region, a frame) is not in the way.
 *
 * @param {{ size: {width:number,height:number}, view: object, obstacles?: object[], previous?: {box: object, rowX: number}|null, gap?: number }} input
 * @returns {{ x: number, y: number, rowX: number }}
 */
export function nextFreeSpot({ size, view, obstacles = [], previous = null, gap = SPOT_GAP }) {
  const follow = previous && contains(view, previous.box);
  const middle = { x: view.x + (view.width - size.width) / 2, y: view.y + (view.height - size.height) / 2 };
  // Too narrow for two in a row from the middle (a phone): start further left, so the row is in the middle.
  const pair = size.width * 2 + gap;
  if (middle.x + pair > view.x + view.width - gap / 2 && pair + gap <= view.width) middle.x = view.x + (view.width - pair) / 2;
  const start = follow ? { x: previous.box.x + previous.box.width + gap, y: previous.box.y } : middle;
  const rowX = follow ? previous.rowX : middle.x;
  const blocking = (spot) => obstacles.filter((box) => touches(spot, box, gap - 1) && !(contains(box, spot) && isRoomy(box, size)));
  const maxRight = Math.max(view.x + view.width - gap / 2, rowX + size.width);

  let y = start.y;
  let x = start.x;
  for (let row = 0; row < 200; row += 1) {
    let rowBottom = y + size.height;
    while (x + size.width <= maxRight) {
      const spot = { x, y, ...size };
      const inTheWay = blocking(spot);
      if (!inTheWay.length) return { x, y, rowX };
      rowBottom = Math.max(y + 1, Math.min(...inTheWay.map((box) => box.y + box.height)));
      x = Math.max(x + 1, ...inTheWay.map((box) => box.x + box.width + gap));
    }
    y = (follow && row === 0 ? Math.max(rowBottom, previous.box.y + previous.box.height) : rowBottom) + gap;
    x = rowX;
  }
  return { ...middle, rowX: middle.x };
}

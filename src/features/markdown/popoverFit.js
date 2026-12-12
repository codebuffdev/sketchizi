/**
 * Decides where a popover that hangs off a toolbar button should go so it is never cut off by the window.
 *
 *   anchor   { left, right, top, bottom }  the button (viewport coordinates)
 *   popup    { width, height }             the popover's natural size (before any max-height)
 *   viewport { width, height }
 *   preferBelow                            the side it would use if there were room
 *
 * Returns { below, maxHeight, dx }: open below (true) or above, a max-height when neither side can hold it
 * (the popover then scrolls inside itself), and a horizontal shift that keeps it inside the window.
 */
export function fitPopover({ anchor, popup, viewport, preferBelow = false, gap = 10, margin = 8, minHeight = 140 }) {
  const room = (below) => (below ? viewport.height - anchor.bottom : anchor.top) - gap - margin;
  let below = Boolean(preferBelow);
  if (popup.height > room(below) && room(!below) > room(below)) below = !below;
  const maxHeight = popup.height > room(below) ? Math.max(minHeight, Math.floor(room(below))) : null;

  const left = (anchor.left + anchor.right) / 2 - popup.width / 2;
  let dx = 0;
  if (left < margin) dx = margin - left;
  else if (left + popup.width > viewport.width - margin) dx = viewport.width - margin - (left + popup.width);
  return { below, maxHeight, dx: Math.round(dx) };
}

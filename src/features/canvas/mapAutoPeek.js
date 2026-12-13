// Pure (React-free) rules for the Canvas Overview auto-peek.

// How long the camera must be still before an auto-opened map tucks itself away.
export const MAP_PEEK_IDLE_MS = 1600;
// Camera moves smaller than this (scene px / zoom delta) are jitter, not navigation.
export const MAP_PEEK_MIN_SCROLL = 2;
export const MAP_PEEK_MIN_ZOOM = 0.001;
// Scene loads, tab switches and "fit" calls move the camera programmatically
// right after the API appears; don't treat that as the user scrolling.
export const MAP_PEEK_SETTLE_MS = 600;

const zoomOf = (zoom) => Number(zoom?.value ?? zoom) || 1;

/** Pure: did the camera move enough to count as the user navigating? */
export function cameraMoved(prev, next) {
  if (!prev || !next) return false;
  return Math.abs((next.scrollX || 0) - (prev.scrollX || 0)) >= MAP_PEEK_MIN_SCROLL
    || Math.abs((next.scrollY || 0) - (prev.scrollY || 0)) >= MAP_PEEK_MIN_SCROLL
    || Math.abs(zoomOf(next.zoom) - zoomOf(prev.zoom)) >= MAP_PEEK_MIN_ZOOM;
}

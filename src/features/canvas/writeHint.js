/** "Enter to write" inside an empty shape that was just selected. It is there to teach the key, so it goes for good once the key was used. */
const KEY = "sketchizi:enter-to-write";
const SHAPES = new Set(["rectangle", "ellipse", "diamond"]);
let known = null;

export const isLearned = () => {
  if (known === null) { try { known = localStorage.getItem(KEY) === "1"; } catch { known = false; } }
  return known;
};
export function markLearned() {
  known = true;
  try { localStorage.setItem(KEY, "1"); } catch { /* then it shows again next time */ }
}

/** Whether `element` can take text with Enter, has none yet, and is big enough on screen for the hint. */
export function wantsHint(element, zoom) {
  return Boolean(element) && SHAPES.has(element.type) && !element.locked && !element.customData
    && !(element.boundElements || []).some((bound) => bound?.type === "text")
    && Math.abs(element.width) * zoom >= 130 && Math.abs(element.height) * zoom >= 48;
}

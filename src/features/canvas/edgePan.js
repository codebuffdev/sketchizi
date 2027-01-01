/**
 * Holding a dragged selection at the edge of the canvas moves the canvas along, so a shape can be carried to a place that is not
 * in view. The editor is told of a pointer move after each step: it puts the selection back under the pointer by itself.
 */
export const EDGE_PX = 36;       // how near the edge it starts
const WAIT_MS = 180;             // passing by the edge does not move the view
const SLOW = 180, FAST = 1100;   // px a second, at the start of the edge and at its end

/** Speed on one axis, in screen px a second: negative towards the start, 0 away from both edges. */
export function edgeSpeed(at, start, end) {
  const before = start + EDGE_PX - at, after = at - (end - EDGE_PX);
  const depth = Math.min(1, Math.max(before, after) / EDGE_PX);
  if (depth <= 0) return 0;
  return (SLOW + (FAST - SLOW) * depth) * (before > after ? -1 : 1);
}

export function attachEdgePan(root, getApi) {
  let pointer = null, frame = 0, since = 0, last = 0, left = false; // `left`: it has been away from the edge, so picking up at the edge starts nothing
  const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; since = 0; };
  const end = () => { stop(); pointer = null; left = false; };
  const speed = () => {
    const box = root.getBoundingClientRect();
    return { x: edgeSpeed(pointer.clientX, box.left, box.right), y: edgeSpeed(pointer.clientY, box.top, box.bottom) };
  };
  const step = (now) => {
    frame = 0;
    const api = getApi(), state = api?.getAppState?.();
    if (!pointer || !state?.selectedElementsAreBeingDragged) { since = 0; return; }
    const { x, y } = speed();
    if (!x && !y) { since = 0; return; }
    since ||= now;
    if (now - since > WAIT_MS) {
      const seconds = Math.min(0.05, (now - last) / 1000), zoom = state.zoom?.value || 1;
      api.updateScene({ appState: { scrollX: state.scrollX - x * seconds / zoom, scrollY: state.scrollY - y * seconds / zoom } });
      root.querySelector("canvas.interactive")?.dispatchEvent(new PointerEvent("pointermove", { ...pointer, bubbles: true, cancelable: true }));
    }
    last = now;
    frame = requestAnimationFrame(step);
  };
  const onDown = (event) => { end(); if (event.button === 0 && event.isPrimary !== false && event.target?.matches?.("canvas.interactive")) pointer = {}; };
  const onMove = (event) => {
    if (!pointer || !event.isTrusted) return;
    if (!event.buttons) { end(); return; }
    const { clientX, clientY, pointerId, pointerType, buttons, altKey, ctrlKey, metaKey, shiftKey } = event;
    pointer = { clientX, clientY, pointerId, pointerType, isPrimary: true, button: -1, buttons, altKey, ctrlKey, metaKey, shiftKey };
    const { x, y } = speed();
    if (!x && !y) { left = true; stop(); } else if (left && !frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  };
  root.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointermove", onMove, true);
  for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, end, true);
  return () => {
    end();
    root.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointermove", onMove, true);
    for (const type of ["pointerup", "pointercancel", "blur"]) window.removeEventListener(type, end, true);
  };
}

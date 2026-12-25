/**
 * Runs `work` once per frame while the pointer moves with a button down, right after Excalidraw handled the move and
 * before React draws the result.
 *
 * Excalidraw starts listening for moves on the window during pointerdown and handles them in an animation frame.
 * Listening on the window too, but only from the window's own pointerdown on (which comes after Excalidraw's), puts
 * our animation frame behind its frame.
 */
export function attachBeforeDraw(root, work, win = window) {
  let frame = 0;
  let listening = false;
  const onMove = () => {
    if (frame) return;
    frame = win.requestAnimationFrame(() => { frame = 0; work(); });
  };
  const stop = () => {
    if (listening) win.removeEventListener("pointermove", onMove);
    listening = false;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
  };
  const start = (event) => {
    stop();
    if (event.button !== 0 || !root.contains(event.target)) return;
    listening = true;
    win.addEventListener("pointermove", onMove);
  };
  win.addEventListener("pointerdown", start);
  win.addEventListener("pointerup", stop, true);
  win.addEventListener("pointercancel", stop, true);
  win.addEventListener("blur", stop);
  return () => {
    stop();
    win.removeEventListener("pointerdown", start);
    win.removeEventListener("pointerup", stop, true);
    win.removeEventListener("pointercancel", stop, true);
    win.removeEventListener("blur", stop);
  };
}

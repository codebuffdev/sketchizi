/**
 * Tells whether a scene change comes from undo / redo. Excalidraw's API has no signal for it, and it re-points bound
 * arrows itself while undoing, which looks exactly like the user dragging an arrow's end off its shape.
 * Undo and redo have two triggers: the shortcut and Excalidraw's own buttons. The scene change follows within the event.
 */
const SETTLE_MS = 150;
const BUTTONS = '[data-testid="button-undo"], [data-testid="button-redo"]';

export function isHistoryShortcut(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
  return ["KeyZ", "KeyY"].includes(event.code) || ["z", "y"].includes(String(event.key || "").toLowerCase());
}

export function watchHistorySteps(target) {
  let timer = 0;
  const mark = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { timer = 0; }, SETTLE_MS);
  };
  const onKeyDown = (event) => { if (isHistoryShortcut(event)) mark(); };
  const onClick = (event) => { if (event.target?.closest?.(BUTTONS)) mark(); };
  target.addEventListener("keydown", onKeyDown, { capture: true });
  target.addEventListener("click", onClick, { capture: true });
  return {
    isActive: () => timer !== 0,
    stop: () => {
      clearTimeout(timer);
      timer = 0;
      target.removeEventListener("keydown", onKeyDown, { capture: true });
      target.removeEventListener("click", onClick, { capture: true });
    },
  };
}

/**
 * Writing past the edge of the canvas makes the browser scroll the editor's own box to show the cursor. That uncovers bare page
 * beside the drawing and leaves every layer out of place. The same distance is given to the canvas instead, as if it was panned.
 */
const ROOM = { side: 48, top: 64, bottom: 96 }; // so the next words do not touch the edge, and the options bar does not cover the line

export function panForScroll(left, top) {
  return {
    x: left ? left + Math.sign(left) * ROOM.side : 0,
    y: top > 0 ? top + ROOM.bottom : top < 0 ? top - ROOM.top : 0,
  };
}

export function followCaret(root, getApi) {
  const onScroll = (event) => {
    const box = event.target;
    if (!(box instanceof Element) || !(box === root || box.classList.contains("excalidraw-container"))) return;
    const left = box.scrollLeft, top = box.scrollTop;
    if (!left && !top) return;
    box.scrollLeft = 0; box.scrollTop = 0;
    const api = getApi(), state = api?.getAppState?.();
    if (!state?.editingTextElement) return;
    const zoom = state.zoom?.value || 1, pan = panForScroll(left, top);
    api.updateScene({ appState: { scrollX: state.scrollX - pan.x / zoom, scrollY: state.scrollY - pan.y / zoom } });
  };
  root.addEventListener("scroll", onScroll, true); // scroll does not bubble
  return () => root.removeEventListener("scroll", onScroll, true);
}

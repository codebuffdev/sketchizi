/**
 * Ctrl+V, Ctrl+C and Ctrl+X reach the canvas whenever it is open and nothing is being typed or read elsewhere.
 * The editor itself listens only while it has the focus, and pastes only with the pointer over the drawing. Both are
 * missing in a tab that was just opened, after a menu, and with the pointer on a bar.
 */
const NOT_TYPED_IN = /^(?:button|checkbox|color|file|image|radio|range|reset|submit)$/;

export function isTypingIn(node) {
  if (!node?.tagName) return false;
  const tag = String(node.tagName).toUpperCase();
  if (tag === "INPUT") return !NOT_TYPED_IN.test(String(node.type || "text"));
  return tag === "TEXTAREA" || tag === "SELECT" || node.isContentEditable === true || Boolean(node.closest?.(".excalidraw-textEditorContainer"));
}

/** Places to look for free canvas: the middle first, then further out. */
export function spotsIn({ left, top, width, height }) {
  return [[.5, .5], [.5, .75], [.5, .25], [.25, .5], [.75, .5], [.2, .85], [.8, .85], [.2, .15], [.8, .15], [.5, .9]]
    .map(([x, y]) => ({ x: Math.round(left + width * x), y: Math.round(top + height * y) }));
}

export function attachCanvasClipboard({ root, getApi, canEdit = false, win = window }) {
  const doc = win.document;
  let pointer = null, ours = false;
  const onMove = (event) => { if (!ours) pointer = { x: event.clientX, y: event.clientY }; };
  const onOut = (event) => { if (event.pointerType === "mouse" && !event.relatedTarget) pointer = null; };
  const onCanvas = (at) => Boolean(at) && Boolean(doc.elementFromPoint(at.x, at.y)?.matches?.("canvas.excalidraw__canvas") && root.contains(doc.elementFromPoint(at.x, at.y)));

  // A closed menu can stay in the page, out of sight.
  const dialogOpen = () => [...doc.querySelectorAll('[aria-modal="true"]')].some((node) => {
    const { width, height, left, right, top, bottom } = node.getBoundingClientRect();
    return width && height && right > 0 && bottom > 0 && left < win.innerWidth && top < win.innerHeight && win.getComputedStyle(node).visibility !== "hidden" && !node.closest('[aria-hidden="true"], [inert]');
  });

  /** Where to paste, or null when the canvas is hidden or fully covered: then the keys are meant for what lies on it. */
  const freeSpot = () => {
    const canvas = root.querySelector("canvas.excalidraw__canvas.interactive");
    if (!canvas?.getClientRects().length || dialogOpen()) return null;
    return onCanvas(pointer) ? pointer : spotsIn(canvas.getBoundingClientRect()).find(onCanvas) || null;
  };
  const takeFocus = () => {
    const container = root.querySelector(".excalidraw.excalidraw-container");
    if (container && !container.contains(doc.activeElement)) container.focus({ preventScroll: true });
  };

  const onPaste = (event) => {
    if (!canEdit || event.defaultPrevented || isTypingIn(event.target) || isTypingIn(doc.activeElement)) return;
    const spot = freeSpot();
    if (!spot) return;
    takeFocus();
    // The editor knows the pointer only from its moves, and a new tab has seen none.
    ours = true;
    doc.dispatchEvent(new win.PointerEvent("pointermove", { clientX: spot.x, clientY: spot.y, pointerType: "mouse", isPrimary: true }));
    ours = false;
  };
  const onCopy = (event) => {
    if (event.defaultPrevented || isTypingIn(event.target) || isTypingIn(doc.activeElement)) return;
    const marked = doc.getSelection?.();
    if (marked && !marked.isCollapsed) return; // words on a panel
    if (Object.values(getApi()?.getAppState?.().selectedElementIds || {}).some(Boolean) && freeSpot()) takeFocus();
  };

  const passive = { capture: true, passive: true };
  const events = [["pointermove", onMove, passive], ["pointerdown", onMove, passive], ["pointerout", onOut, passive], ["paste", onPaste, true], ["copy", onCopy, true], ["cut", onCopy, true]];
  events.forEach(([name, handler, options]) => win.addEventListener(name, handler, options));
  return () => events.forEach(([name, handler, options]) => win.removeEventListener(name, handler, options));
}

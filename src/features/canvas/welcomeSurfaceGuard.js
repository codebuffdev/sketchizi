// While the "Start with" launch modal (or the design studio screen) is open, nothing may reach the canvas
// underneath it: no clipboard paste, no file drop, no image-picker shortcut. Otherwise a clipboard image
// (for example a screenshot of this very modal) would be inserted behind the modal and show up on the
// "blank" canvas the user picks next.

export const WELCOME_SURFACE_SELECTOR = ".startup-canvas-chooser, .design-studio-screen";

export function isWelcomeSurfaceOpen(doc = typeof document === "undefined" ? null : document) {
  return Boolean(doc?.querySelector?.(WELCOME_SURFACE_SELECTOR));
}

const isEditableTarget = (node) => Boolean(node) && (
  node.isContentEditable === true
  || /^(TEXTAREA|INPUT|SELECT)$/.test(String(node.tagName || ""))
);

/**
 * Swallows a paste/drop/dragover while a welcome surface is open. Returns true when it did.
 * A paste aimed at a text field (rename boxes, search, forms on the dashboard that opens
 * from the chooser) is the user typing, not canvas ingest, so it is left alone.
 */
export function swallowIfWelcomeSurfaceOpen(event, doc) {
  if (!isWelcomeSurfaceOpen(doc)) return false;
  if (event?.type === "paste" && isEditableTarget(event.target)) return false;
  event.preventDefault?.();
  event.stopPropagation?.();
  event.stopImmediatePropagation?.();
  return true;
}

/**
 * Window-capture guard that runs even when no canvas hook is mounted (Excalidraw pastes on document).
 * What is dragged over or dropped on the welcome page itself is handed to `onDrag`: it turns files into diagrams.
 */
export function attachWelcomeIngestGuard(win = window, onDrag = null) {
  const handler = (event) => {
    if (swallowIfWelcomeSurfaceOpen(event, win.document) && event.type !== "paste" && event.target?.closest?.(".startup-canvas-chooser")) onDrag?.(event);
  };
  const events = ["paste", "drop", "dragover"];
  events.forEach((name) => win.addEventListener(name, handler, true));
  return () => events.forEach((name) => win.removeEventListener(name, handler, true));
}

/** Ids present when the welcome surface opened, so side effects that land while it is open can be removed. */
export function elementsAddedSince(baselineIds, sceneElements) {
  const baseline = baselineIds instanceof Set ? baselineIds : new Set();
  return (Array.isArray(sceneElements) ? sceneElements : []).filter((el) => el && !baseline.has(el.id));
}

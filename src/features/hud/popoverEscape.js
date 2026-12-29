/**
 * Escape closes the top-most open dock popover, and only that.
 *
 * The one listener is registered when this module loads (window, capture phase), ahead of the app and editor listeners
 * that are added on mount: those swallow Escape while text is edited, or clear the selection, which left the popover
 * stuck open or cost the user their selection.
 */
const closers = [];

if (typeof window !== "undefined" && !window.__skPopoverEscape) {
  window.__skPopoverEscape = true;
  window.addEventListener("keydown", (event) => {
    const close = event.key === "Escape" ? closers[closers.length - 1] : null;
    if (!close || close(event) === false) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

/** Registers `close` while a popover is open; it returns false to leave the key to others. Returns the function that unregisters it. */
export function closeOnEscape(close) {
  closers.push(close);
  return () => {
    const index = closers.lastIndexOf(close);
    if (index >= 0) closers.splice(index, 1);
  };
}

/** Sent before Export Studio opens. A tab that is no drawing takes it (preventDefault) and shows its own way to export. */
export const EXPORT_EVENT = "sketchizi:export";
/** False when a tab took it. `format`: "png" or "svg" when someone asked for just that picture. */
export const offerExport = (format = "") => window.dispatchEvent(new CustomEvent(EXPORT_EVENT, { cancelable: true, detail: { format } }));

/**
 * Routes the global export shortcut to Sketchizi's Export Studio before
 * Excalidraw's own window/document keyboard handlers can process it.
 */
export function registerExportStudioShortcut({ target = window, openExportStudio }) {
  const onKeyDown = (event) => {
    const isExportStudioShortcut =
      (event.ctrlKey || event.metaKey) && event.shiftKey && String(event.key || "").toLowerCase() === "e";
    if (!isExportStudioShortcut) return;

    const typingTarget = event.target?.closest?.('input, textarea, [contenteditable="true"]');
    if (typingTarget) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    openExportStudio?.();
  };

  target.addEventListener("keydown", onKeyDown, true);
  return () => target.removeEventListener("keydown", onKeyDown, true);
}

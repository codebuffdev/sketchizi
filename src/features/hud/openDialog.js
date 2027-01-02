/**
 * Whether a dialog is open that can be seen. Closed ones can stay in the page, out of sight: the editor keeps its colour
 * picker there while a shape is selected or a drawing tool is on. `except` is a selector of dialogs that do not count.
 */
export function isDialogOpen(win = window, except = "") {
  return [...win.document.querySelectorAll('[aria-modal="true"]')].some((node) => {
    if (except && node.matches(except)) return false;
    const { width, height, left, right, top, bottom } = node.getBoundingClientRect();
    return width && height && right > 0 && bottom > 0 && left < win.innerWidth && top < win.innerHeight && win.getComputedStyle(node).visibility !== "hidden" && !node.closest('[aria-hidden="true"], [inert]');
  });
}

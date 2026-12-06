/**
 * Focus management for the floating toolbar.
 *
 * Problem: a freshly created, still-empty text element is cleaned up when its editor blurs. Clicking a toolbar
 * control moves focus away from the editor, which must NOT count as "the user clicked empty canvas".
 *
 * Strategy (deliberate, not a blanket preventDefault):
 *  1. Every toolbar root and every popover/dropdown it renders is marked data-floating-toolbar="true".
 *  2. mousedown on a non-text control calls preventDefault, so focus never leaves the editor at all.
 *  3. Real text inputs/selects inside the toolbar keep native behaviour; editors ask `isToolbarFocusMove`
 *     before treating a blur as a commit.
 *  4. Empty-element deletion goes through `shouldDeleteEmptyElement`, which only allows genuine commits.
 */

export const FLOATING_TOOLBAR_ATTR = "data-floating-toolbar";
export const FLOATING_TOOLBAR_SELECTOR = `[${FLOATING_TOOLBAR_ATTR}="true"]`;

const asElement = (node) => (node && typeof node.closest === "function" ? node : node?.parentElement || null);

/** True when `target` is the floating toolbar or any descendant (dropdowns and popovers included). */
export function isInsideFloatingToolbar(target) {
  const el = asElement(target);
  return Boolean(el && el.closest(FLOATING_TOOLBAR_SELECTOR));
}

/** Controls that need native focus/selection behaviour (typing, native pickers). */
export function isNativeTextControl(target) {
  const el = asElement(target);
  return Boolean(el && el.closest("input, textarea, select, [contenteditable='true'], label"));
}

/** Should the toolbar's mousedown handler call preventDefault to keep the editor focused? */
export function shouldKeepEditorFocus(target) {
  return isInsideFloatingToolbar(target) && !isNativeTextControl(target);
}

/** A blur/focusout whose destination is inside the toolbar is NOT an editor commit. */
export function isToolbarFocusMove(event) {
  return isInsideFloatingToolbar(event?.relatedTarget);
}

/** A document pointerdown that landed in the toolbar is NOT a click on empty canvas. */
export function isToolbarPointerEvent(event) {
  return isInsideFloatingToolbar(event?.target);
}

export const COMMIT_TRIGGERS = Object.freeze(["escape", "mod-enter", "canvas-click", "blur"]);

const isBlank = (content) => String(content ?? "").trim().length === 0;

/**
 * Whether an empty element should be removed. Only a genuine commit may delete it; toolbar interactions
 * (trigger "toolbar") and unknown triggers never do.
 */
export function shouldDeleteEmptyElement({ content, trigger, isNew = true }) {
  if (!isNew) return false;
  if (!COMMIT_TRIGGERS.includes(trigger)) return false;
  return isBlank(content);
}

/** Restore focus (and caret) to an editor after a toolbar action. Returns true when focus was restored. */
export function restoreEditorFocus(editor, selection = null) {
  if (!editor || typeof editor.focus !== "function") return false;
  editor.focus({ preventScroll: true });
  if (selection && typeof editor.setSelectionRange === "function") {
    try { editor.setSelectionRange(selection.start, selection.end); } catch { /* not a text control */ }
  }
  return true;
}

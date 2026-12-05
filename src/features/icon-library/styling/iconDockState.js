// Decides how the contextual Tool Options dock presents a selection that contains styleable icons.
//
// Kept pure (no React, no Excalidraw) so the exact condition that once hid the dock for a lone
// icon image can be unit-tested. The dock's own `supported` flag is a *drawing-tool* list
// (shape / line / draw / text / ...) and has never included "image".

/**
 * @param {object}   input
 * @param {object[]} input.selected     live selected elements
 * @param {boolean}  input.isSelection  something is selected (or text is being edited)
 * @param {boolean}  input.supported    the dock supports the first selected element's type / active tool
 * @param {boolean}  input.canEdit
 * @param {boolean}  input.hasTargets   useIconAppearance(): the selection contains styleable icons
 */
export function deriveIconDockState({ selected = [], isSelection = false, supported = false, canEdit = true, hasTargets = false } = {}) {
  const iconSelection = Boolean(isSelection && hasTargets);
  // Image-only icon selection: element stroke / fill / opacity don't apply to image artwork, so the
  // dock offers Icon Appearance (which owns colour + opacity) plus layer order / align.
  const iconOnlySelection = iconSelection && selected.length > 0 && selected.every((element) => element?.type === "image");
  const isVisible = Boolean(canEdit && (isSelection ? supported || selected.length > 1 || iconSelection : supported));
  return { iconSelection, iconOnlySelection, isVisible };
}

/**
 * Auto-open policy for the Icon Appearance inspector: it opens when the selection changes to one that
 * contains Essential icons, unless the person closed it with (x) this session. The dock's Appearance pill
 * clears the dismissal. Pure so the rule is unit-testable.
 */
export function shouldAutoOpenInspector({ hasTargets = false, dismissed = false, selectionChanged = false, open = false } = {}) {
  return Boolean(hasTargets && !dismissed && selectionChanged && !open);
}

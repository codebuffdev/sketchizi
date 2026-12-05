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
  // A single Essential icon is styled entirely on the canvas item (inspector + corner Pencil), so the
  // bottom floating dock stays hidden for it.
  const loneEssentialIcon = Boolean(iconOnlySelection && selected.length === 1);
  const isVisible = Boolean(canEdit && !loneEssentialIcon && (isSelection ? supported || selected.length > 1 || iconSelection : supported));
  return { iconSelection, iconOnlySelection, isVisible };
}


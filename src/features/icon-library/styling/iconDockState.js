// Decides how the options bar presents a selection that contains icons whose color can change.
// Kept pure (no React, no Excalidraw) so it can be unit-tested. The bar's own `supported` flag is a list of
// drawing tools (shape / line / draw / text / ...) and has never included "image".

/**
 * @param {object[]} input.selected     selected elements, without the names of icons
 * @param {boolean}  input.isSelection  something is selected (or text is being edited)
 * @param {boolean}  input.supported    the bar supports the first selected element's type / active tool
 * @param {boolean}  input.canEdit
 * @param {boolean}  input.hasTargets   the selection contains icons whose color can change
 */
export function deriveIconDockState({ selected = [], isSelection = false, supported = false, canEdit = true, hasTargets = false } = {}) {
  const iconSelection = Boolean(isSelection && hasTargets);
  // Only pictures: the bar shows what applies to icons (color, line width, opacity, layer order, align).
  const iconOnlySelection = Boolean(isSelection) && (iconSelection || selected.length > 1) && selected.every((element) => element?.type === "image");
  const isVisible = Boolean(canEdit && (isSelection ? supported || selected.length > 1 || iconSelection : supported));
  return { iconSelection, iconOnlySelection, isVisible };
}

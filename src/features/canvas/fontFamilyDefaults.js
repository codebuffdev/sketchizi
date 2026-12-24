// Font-family identifiers supported by the pinned @excalidraw/excalidraw 0.18.0 build.
// Keep these numeric IDs aligned with Excalidraw's FONT_FAMILY constants.
export const DEFAULT_FONT_FAMILY_ID = 4; // Kalam (host font registered on FONT_FAMILY as 4, see ToolOptionsDock.jsx)
const SUPPORTED_FONT_FAMILY_IDS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 21, 22]); // 21: JetBrains Mono, 22: Zed Mono, host fonts, see richText/hostFonts.js
// Virgil ("Handwritten") and Excalifont: no longer offered. Text already saved in them keeps its look; new text never uses them.
const RETIRED_FONT_FAMILY_IDS = new Set([1, 5]);

export function normalizeFontFamilyId(value) {
  return typeof value === "number" && Number.isInteger(value) && SUPPORTED_FONT_FAMILY_IDS.has(value)
    ? value
    : null;
}

/** The font new text may start with: `value` when it is still offered, else null. */
export function newTextFontFamilyId(value) {
  const id = normalizeFontFamilyId(value);
  return id !== null && !RETIRED_FONT_FAMILY_IDS.has(id) ? id : null;
}

/** Element skeletons whose texts and labels all name an offered font. Other elements keep their identity. */
export function withAppFonts(skeletons) {
  const font = (text) => ({ ...text, fontFamily: newTextFontFamilyId(text.fontFamily) ?? DEFAULT_FONT_FAMILY_ID });
  return (skeletons || []).map((item) => {
    if (!item) return item;
    if (item.type === "text") return font(item);
    const patch = {};
    if (item.label?.text !== undefined) patch.label = font(item.label);
    for (const end of ["start", "end"]) if (item[end]?.type === "text") patch[end] = font(item[end]);
    return Object.keys(patch).length ? { ...item, ...patch } : item;
  });
}

export function getTextFontFamilyMap(elements = []) {
  const result = new Map();
  for (const element of elements) {
    if (!element || element.isDeleted || element.type !== "text" || typeof element.id !== "string") continue;
    const fontFamily = normalizeFontFamilyId(element.fontFamily);
    if (fontFamily !== null) result.set(element.id, fontFamily);
  }
  return result;
}

/**
 * Detect a font choice as soon as Excalidraw changes currentItemFontFamily while
 * the font picker is open. Excalidraw 0.18 updates this appState field before
 * it closes the popup, so waiting only for the popup-close transition loses the
 * choice and allows the default to overwrite it. A selected-element change is
 * retained as a fallback for version-specific callback ordering. Merely selecting
 * a text element does not change the default.
 */
export function detectFontFamilyPreferenceChange({
  previousAppState,
  appState,
  previousTextFontFamilies = new Map(),
  elements = [],
  ignoreElementChanges = false,
} = {}) {
  const previousFont = normalizeFontFamilyId(previousAppState?.currentItemFontFamily);
  const currentFont = newTextFontFamilyId(appState?.currentItemFontFamily);
  const fontPickerWasOrIsOpen = previousAppState?.openPopup === "fontFamily" || appState?.openPopup === "fontFamily";

  // Capture the change while the picker is still open. Do not rely on seeing
  // currentItemFontFamily change again when the popup closes: it may already
  // contain the selected font by then.
  if (fontPickerWasOrIsOpen && currentFont !== null && currentFont !== previousFont) {
    return currentFont;
  }

  if (ignoreElementChanges) return null;

  const selectedIds = new Set(
    Object.entries(appState?.selectedElementIds || {})
      .filter(([, selected]) => Boolean(selected))
      .map(([id]) => id),
  );
  const editingId = appState?.editingTextElement?.id;
  if (editingId) selectedIds.add(editingId);
  if (!selectedIds.size) return null;

  const changedFamilies = new Set();
  for (const element of elements) {
    if (!element || element.isDeleted || element.type !== "text" || !selectedIds.has(element.id)) continue;
    const previousFamily = previousTextFontFamilies.get(element.id);
    const nextFamily = newTextFontFamilyId(element.fontFamily);
    if (previousFamily !== undefined && nextFamily !== null && previousFamily !== nextFamily) {
      changedFamilies.add(nextFamily);
    }
  }

  return changedFamilies.size === 1 ? [...changedFamilies][0] : null;
}

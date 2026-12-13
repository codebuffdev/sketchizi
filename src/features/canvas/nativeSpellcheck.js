const CANVAS_TEXT_SELECTOR = ".excalidraw textarea.excalidraw-wysiwyg, .excalidraw .sketchizi-runs-editor";
const DEFAULT_LANG = "en";

/** Legacy opt-in flag. The key is only cleaned up; spellcheck no longer depends on it. */
export const LEGACY_SPELLCHECK_PREFERENCE_KEY = "sketchizi:spellcheck-enabled";

/** Native browser spellcheck is on while typing in every canvas text editor (textarea.excalidraw-wysiwyg included). */
export const SPELLCHECK_ENABLED = true;

export function clearLegacySpellcheckPreference(storage = typeof localStorage === "undefined" ? null : localStorage) {
  try { storage?.removeItem(LEGACY_SPELLCHECK_PREFERENCE_KEY); } catch { /* storage can be blocked */ }
}

/** Chromium/Vivaldi only spellchecks reliably when the document declares a language. */
export function ensureDocumentLang(doc = typeof document === "undefined" ? null : document) {
  const html = doc?.documentElement;
  if (!html?.getAttribute || !html.setAttribute) return;
  if (!html.getAttribute("lang")) html.setAttribute("lang", DEFAULT_LANG);
}

export function applyCanvasSpellcheck(root = document) {
  if (!root?.querySelectorAll) return 0;
  ensureDocumentLang(root.ownerDocument || root);
  const fields = root.querySelectorAll(CANVAS_TEXT_SELECTOR);
  fields.forEach((field) => {
    if (field.getAttribute("spellcheck") !== "true") field.setAttribute("spellcheck", "true");
    if (field.spellcheck !== true) field.spellcheck = true;
  });
  return fields.length;
}

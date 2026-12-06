/**
 * Pure rules for the Code Block toolbar (language, font size, line numbers). Shared by the committed-element path
 * (spatialTextScene.patchSpatialElement) and the live editor session so both behave identically.
 */
import { CODE_TOOLBAR_LANGUAGES, CODE_FONT_SIZE, clampCodeFontSize } from "../spatialText/spatialTextModel.js";
import { CODE_LANGUAGES, languageForFilename, withLanguage } from "./codeLanguages.js";

export { CODE_TOOLBAR_LANGUAGES, CODE_FONT_SIZE };

/** Language shown in the selector: derived from the filename, as everywhere else in the code block. */
export const codeLanguageOf = (data) => languageForFilename(data?.filename);

export const codeLanguageLabel = (language) => CODE_LANGUAGES[language]?.label || "Plain text";

/**
 * Returns the next raw data. Content is NEVER touched by a toolbar patch (language changes preserve code).
 * Changing font size or the gutter changes the natural size, so the stored size floor is dropped for those.
 */
export function applyCodeToolbarPatch(data, patch = {}) {
  const next = { ...data };
  if (patch.language && CODE_LANGUAGES[patch.language]) next.filename = withLanguage(next.filename, patch.language);
  if (patch.fontSize !== undefined) { next.fontSize = clampCodeFontSize(patch.fontSize); delete next.box; }
  if (patch.fontSizeDelta) { next.fontSize = clampCodeFontSize((Number(next.fontSize) || CODE_FONT_SIZE.default) + patch.fontSizeDelta); delete next.box; }
  if (patch.showLineNumbers !== undefined) { next.showLineNumbers = Boolean(patch.showLineNumbers); delete next.box; }
  return next;
}

import { flushSync } from "react-dom";

/** What the editors of all studios share: Fira Code, whose characters are all 0.6 of the font size wide. */
export const EDITOR_FONT_SIZE = 17;
export const CHARACTER_WIDTH = 0.6;

/** Width in pixels of the column with line numbers: wider for long files and large text. */
export const editorGutter = (lineCount, fontSize) => Math.max(38, Math.ceil(String(lineCount).length * fontSize * CHARACTER_WIDTH) + 20);

/**
 * Puts a changed text in the editor with the cursor in its place, at once: a moment later, and the next letter that is
 * typed lands at the end of the text. `update` sets the state that the editor shows.
 */
export function replaceEditorText(editor, update, caret) {
  flushSync(update);
  editor.focus();
  editor.setSelectionRange(caret, caret);
}

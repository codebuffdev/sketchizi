import { useCallback, useState } from "react";
import { flushSync } from "react-dom";

/** What the editors of all studios share: Fira Code, whose characters are all 0.6 of the font size wide. */
export const EDITOR_FONT_SIZE = 17;
export const CHARACTER_WIDTH = 0.6;

const SIZE_KEY = "sketchizi.studio.fontSize", SMALLEST = 10, LARGEST = 20;
const storedSize = () => {
  try { const size = Number(window.localStorage.getItem(SIZE_KEY)); return size >= SMALLEST && size <= LARGEST ? Math.round(size) : EDITOR_FONT_SIZE; } catch { return EDITOR_FONT_SIZE; }
};
/** The text size of the studios' editors, one for all, kept across visits. Set it like a state, with a function. */
export function useStudioFontSize() {
  const [size, setSize] = useState(storedSize);
  const change = useCallback((next) => setSize((now) => {
    const wanted = next(now);
    try { window.localStorage.setItem(SIZE_KEY, String(wanted)); } catch { /* storage can be blocked: the size still applies until the studio closes */ }
    return wanted;
  }), []);
  return [size, change];
}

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

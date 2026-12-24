/** What the YAML editors of both studios share: Fira Code, whose characters are all 0.6 of the font size wide. */
export const EDITOR_FONT_SIZE = 17;
export const CHARACTER_WIDTH = 0.6;

/** Width in pixels of the column with line numbers: wider for long files and large text. */
export const editorGutter = (lineCount, fontSize) => Math.max(38, Math.ceil(String(lineCount).length * fontSize * CHARACTER_WIDTH) + 20);

// The document a new file starts with, for every kind of file the Dashboard can create. It holds what a new tab of
// that kind starts with, so opening the file gives the same thing as making the tab.
import { createFramesScaffold } from "../frames/frameElements.js";
import { createMarkdownDoc } from "../markdown/markdownDocModel.js";
import { createDefaultPagesSnapshot } from "../pages/defaultPagesSnapshot.js";
import { createBoard } from "../thinking/thinkingModel.js";
import { createLab } from "../network-lab/newLab.js";
import { createAiLab } from "../ai-lab/newAiLab.js";
import { AI_LAB_TAB_MODE, MARKDOWN_TAB_MODE, NETWORK_TAB_MODE, STORYBOARD_TAB_MODE, SYSTEM_DESIGN_TAB_MODE, THINKING_TAB_MODE, withTabModeExtension } from "./cloudTabMode.js";

/** The kinds of the New file menu, in its order. */
export const NEW_FILE_KINDS = Object.freeze(["canvas", "pages", SYSTEM_DESIGN_TAB_MODE, NETWORK_TAB_MODE, STORYBOARD_TAB_MODE, THINKING_TAB_MODE, MARKDOWN_TAB_MODE, AI_LAB_TAB_MODE]);

export function newFileDocument(kind, name) {
  const blank = { elements: [], appState: {}, files: {}, metadata: {}, extensions: {} };
  const marked = (content = {}) => withTabModeExtension({}, { type: kind, mode: kind, ...content });
  switch (kind) {
    case "pages": return { ...blank, elements: createDefaultPagesSnapshot(null).elements };
    case SYSTEM_DESIGN_TAB_MODE: return { ...blank, extensions: marked() };
    case NETWORK_TAB_MODE: return { ...blank, extensions: marked({ networkLab: createLab({ title: name }) }) };
    case STORYBOARD_TAB_MODE: return { ...blank, ...createFramesScaffold(), extensions: marked() };
    case THINKING_TAB_MODE: return { ...blank, extensions: marked({ thinkingBoard: createBoard({ title: name }) }) };
    case MARKDOWN_TAB_MODE: return { ...blank, extensions: marked({ markdownDoc: createMarkdownDoc({ title: name, text: "" }) }) };
    case AI_LAB_TAB_MODE: return { ...blank, extensions: marked({ aiLab: createAiLab({ title: name }) }) };
    default: return blank;
  }
}

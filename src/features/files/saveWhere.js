export const SAVE_EVENT = "sketchizi:save";
/** Ctrl/Cmd+S and "Save" in the command palette: asks where to save the open tab (see SaveWhere.jsx). */
export const askWhereToSave = () => window.dispatchEvent(new CustomEvent(SAVE_EVENT));

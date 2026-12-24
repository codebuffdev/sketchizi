export const DEFAULT_SKETCHIZI_DOCUMENT_TITLE = "Sketchizi — Free Online Whiteboard, Drawing & Diagram Tool";

export function getCanvasBrowserTitle(canvasName) {
  const name = String(canvasName || "").trim();
  // "Canvas 1" is what a new visitor gets: search engines see that page and must read what the site is.
  if (!name || name === "Untitled drawing" || name === "Canvas 1") return DEFAULT_SKETCHIZI_DOCUMENT_TITLE;
  return `${name} - Sketchizi`;
}

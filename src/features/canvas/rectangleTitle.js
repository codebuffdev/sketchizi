// The name a user gives a rectangle. It lives in customData and is drawn above the shape: by RectangleTitles.jsx on
// screen and by features/export/sceneDecorations.js in exported pictures.

export const TITLE_KEY = "sketchiziRectangleTitle";
export const TITLE_HEIGHT = 26;
export const TITLE_GAP = 7;
export const TITLE_INSET = 6;
export const TITLE_MAX_WIDTH = 260;

export function isTitleableRectangle(element) {
  return element?.type === "rectangle" && !element.isDeleted && !element.customData?.sketchiziPagePaper;
}

export function getTitle(element) {
  const value = element?.customData?.[TITLE_KEY];
  return typeof value === "string" ? value.trim() : "";
}

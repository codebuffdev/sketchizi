// With the dot pattern on, words begin on a dot: a click for new text takes the nearest column and the nearest row, so texts
// that were typed one by one stand in line. Words in a box stay in its middle, and text that is there already is not moved.
import { getLineHeight } from "@excalidraw/common";
import { editorOf } from "./emptyShapeGrip.js";
import { DOT_STEP } from "./gridSpotlight.js";

const onDot = (value) => Math.round(value / DOT_STEP) * DOT_STEP || 0;

/**
 * The top left corner for a text of this height that is asked for at a point. `column` is a left edge it lines up with already.
 * A row that would run into a text above or below (`texts`) is left for the next one, on the side that was clicked.
 */
export function textPlaceOnDots(x, y, lineHeight, { column = null, texts = [] } = {}) {
  const left = column !== null && Math.abs(column - x) < 0.1 ? column : onDot(x);
  const inWay = (row) => texts.find((text) => !text.isDeleted && !text.angle && left < text.x + text.width && left + lineHeight > text.x
    && Math.min(row + lineHeight / 2, text.y + text.height) - Math.max(row - lineHeight / 2, text.y) > lineHeight * 0.1);
  const first = onDot(y), hit = inWay(first);
  let row = first;
  if (hit) {
    const way = y < hit.y + hit.height / 2 ? -DOT_STEP : DOT_STEP;
    for (let steps = 0; steps < 2 && inWay(row); steps += 1) row += way;
    if (inWay(row)) row = first; // no room close by: where it was clicked
  }
  return { x: left, y: row - lineHeight / 2 };
}

let column = null;
/** The guides say which left edge the press was pulled to (older text that stands between the dots), or null. */
export const holdTextColumn = (x) => { column = x; };

/** The editor asks where new text goes only after it looked for a box, an arrow or a text at that place. Returns an undo. */
export function attachTextToDots(root) {
  const editor = editorOf(root), ask = editor?.getTextCreationGridPoint;
  if (!ask) return () => {};
  const place = function getTextCreationGridPoint(x, y) {
    const press = this.lastPointerDownEvent;
    const own = ask.call(this, x, y);
    if (own || press?.altKey || press?.ctrlKey || press?.metaKey || press?.shiftKey) return own; // "Snap to grid", or placed freely
    const { currentItemFontSize, currentItemFontFamily } = this.state;
    return textPlaceOnDots(x, y, currentItemFontSize * getLineHeight(currentItemFontFamily), { column, texts: this.scene.getNonDeletedElements().filter((element) => element.type === "text") });
  };
  editor.getTextCreationGridPoint = place;
  return () => { if (editor.getTextCreationGridPoint === place) editor.getTextCreationGridPoint = ask; };
}

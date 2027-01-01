// The words on an arrow that is too short for them: beside the line instead of over it, and clear of the two shapes.
import { LinearElementEditor } from "@excalidraw/element";
import { labelSpot } from "./arrowLabelSpot.js";
import { readConnectorBindings } from "./connectorBinding.js";

/** Where the words of an arrow are drawn. `elements`: Map by id. */
export const labelPositionOf = (arrow, text, elements) => LinearElementEditor.getBoundTextElementPosition(arrow, text, elements);

// Drawing, clicking, writing and exporting all ask the editor for this one position.
const onTheLine = LinearElementEditor.computeBoundTextElementPosition;
if (typeof onTheLine === "function" && !onTheLine.sketchizi) {
  const besideWhenShort = (arrow, text, elements) => {
    const at = onTheLine(arrow, text, elements);
    if (arrow.type !== "arrow" || !(arrow.points?.length > 1)) return at;
    const { start, end } = readConnectorBindings(arrow);
    return labelSpot(arrow, text, at, [start, end].map((binding) => binding && elements?.get?.(binding.elementId)).filter(Boolean));
  };
  besideWhenShort.sketchizi = true;
  LinearElementEditor.computeBoundTextElementPosition = besideWhenShort;
}

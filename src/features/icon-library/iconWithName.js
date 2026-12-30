// An icon on the canvas: its picture, with the name underneath if wanted, moved as one.
import { DEFAULT_FONT_FAMILY_ID } from "../canvas/fontFamilyDefaults.js";
import { convertToExcalidrawElements } from "../canvas/convertElements.js";
import { wrapIconName } from "./iconFile.js";

export const ICON_SIZE = 64;
/** The width an icon takes in a row, whatever the length of its name. */
export const ICON_SLOT_WIDTH = 136;
const NAME_GAP = 8;

/** The elements of an icon at (0, 0): picture and name in one group, or without a `name` the picture alone. */
export function iconWithName({ name = null, fileId, groupId, imageData = {}, nameData = {} }) {
  const groupIds = name ? [groupId] : [];
  return convertToExcalidrawElements([
    { type: "image", x: 0, y: 0, width: ICON_SIZE, height: ICON_SIZE, fileId, status: "saved", groupIds, customData: imageData },
    ...(name ? [{
      type: "text", x: ICON_SIZE / 2, y: ICON_SIZE + NAME_GAP, text: wrapIconName(name), fontSize: 16, fontFamily: DEFAULT_FONT_FAMILY_ID,
      textAlign: "center", verticalAlign: "top", strokeColor: "#1e1e1e", backgroundColor: "transparent", groupIds, customData: { ...nameData, iconLabel: true },
    }] : []),
  ]);
}

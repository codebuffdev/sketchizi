import { reconcileElements, restoreElements } from "@excalidraw/excalidraw";
import { inRoomOrder, mergeInRoomOrder } from "./roomOrder.js";

/** Elements as they came in from the room, in their stacking order and safe to use. */
export const restoreRoomElements = (elements, existing = null) => restoreElements(inRoomOrder(elements), existing, { repairBindings: true });

export const mergeRoomElements = (local, remote, appState) => mergeInRoomOrder(local, remote, (mine, theirs) => reconcileElements(mine, theirs, appState));

// "Only what is selected": a selected frame brings what lies in it, a selected shape the words written in it.
import { elementsOnFrame } from "../frames/framePictures.js";

const isFrame = ({ type }) => type === "frame" || type === "magicframe";

/** { elements, exportingFrame }. A frame on its own is cut at its edge, like when it is presented. */
export function exportSelection(all, selectedIds) {
  const elements = all.filter((element) => !element.isDeleted);
  const selected = elements.filter(({ id }) => selectedIds.has(id));
  if (selected.length && selected.every((element) => isFrame(element) || selectedIds.has(element.frameId)) && selected.filter(isFrame).length === 1) {
    const exportingFrame = selected.find(isFrame);
    return { elements: elementsOnFrame(elements, exportingFrame), exportingFrame };
  }
  const frames = new Set(selected.filter(isFrame).map(({ id }) => id));
  const taken = new Set(elements.filter(({ id, frameId }) => selectedIds.has(id) || frames.has(frameId)).map(({ id }) => id));
  return { elements: elements.filter(({ id, containerId }) => taken.has(id) || taken.has(containerId)), exportingFrame: null };
}

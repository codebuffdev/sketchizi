// Words in a box are centred line by line, which leaves the markers of a list ragged. A list in a box starts at the left.
import { computeBoundTextPosition } from "@excalidraw/element";

/** The text as it stands once it holds a list; the same object when nothing changes. `elements`: Map by id. */
export function listInBox(text, elements) {
  const box = text?.containerId && text.textAlign === "center" ? elements.get(text.containerId) : null;
  if (!box || box.type === "arrow") return text;
  const list = { ...text, textAlign: "left" };
  return { ...list, x: computeBoundTextPosition(box, list, elements).x };
}

/** The same for the text being written, right after its first marker. */
export function alignListInBox(api, editing) {
  const scene = api?.getSceneElementsIncludingDeleted?.();
  if (!scene || !editing) return;
  const list = listInBox(editing, new Map(scene.map((element) => [element.id, element])));
  if (list === editing) return;
  const changed = { ...list, version: (Number(editing.version) || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() };
  api.updateScene({ elements: scene.map((element) => (element.id === editing.id ? changed : element)), captureUpdate: "EVENTUALLY" });
}

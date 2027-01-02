// An empty box is taken hold of anywhere inside, like one with words in it. The editor itself wants its thin outline.
// A box drawn around other things stays open inside: there a drag still selects what it holds.
import { hitElementItself } from "@excalidraw/element";
import { isOutlineShape } from "./connectorBinding.js";

const CLOSED = new Set(["rectangle", "diamond", "ellipse"]);
const isShape = (element) => CLOSED.has(element?.type) || isOutlineShape(element);
const middle = (element) => ({ x: element.x + element.width / 2, y: element.y + element.height / 2 });
const fits = (x, y, { x: left, y: top, width, height }) => x >= left && x <= left + width && y >= top && y <= top + height;

/** What lies in it: anything with its middle inside that is smaller. Arrows and lines only pass through. */
export function holdsOthers(shape, elements) {
  return elements.some((other) => {
    if (other.id === shape.id || other.isDeleted || other.type === "arrow" || other.containerId === shape.id) return false;
    if (other.type === "line" && !isOutlineShape(other)) return false;
    if (other.groupIds?.some((id) => shape.groupIds?.includes(id))) return false; // parts of the same drawing
    const { x, y } = middle(other);
    return other.width * other.height < shape.width * shape.height && fits(x, y, shape);
  });
}

/** Does it reach past all four sides of the view? Then nothing but its inside is left to click on. */
export function fillsView(shape, { scrollX = 0, scrollY = 0, width = 0, height = 0, zoom } = {}) {
  const scale = zoom?.value || 1;
  return shape.x < -scrollX && shape.y < -scrollY && shape.x + shape.width > width / scale - scrollX && shape.y + shape.height > height / scale - scrollY;
}

/** The topmost empty shape around a point where nothing else was hit. `isInside(shape)` knows its outline. */
export function emptyShapeAt(x, y, elements, state, isInside) {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const shape = elements[index];
    if (shape.isDeleted || shape.locked || shape.frameId && state.selectedElementIds?.[shape.frameId] || !isShape(shape)) continue;
    const reach = shape.angle ? Math.hypot(shape.width, shape.height) / 2 : 0, { x: cx, y: cy } = middle(shape);
    if (reach ? Math.hypot(x - cx, y - cy) > reach : !fits(x, y, shape)) continue;
    if (isInside(shape) && !holdsOthers(shape, elements) && !fillsView(shape, state)) return shape;
  }
  return null;
}

/** The editor itself, for the few questions it has no official way to answer. */
export function editorOf(root) {
  const node = root?.querySelector?.(".excalidraw.excalidraw-container") || root?.querySelector?.(".excalidraw");
  const key = node && Object.keys(node).find((name) => name.startsWith("__reactFiber$"));
  for (let fiber = key ? node[key] : null; fiber; fiber = fiber.return) {
    if (typeof fiber.stateNode?.getElementsAtPosition === "function") return fiber.stateNode;
  }
  return null;
}

/** Hovering, clicking, dragging and the right-click menu all ask the editor this one question. Returns an undo. */
export function gripEmptyShapes(root, win = window) {
  const editor = editorOf(root);
  if (!editor?.scene) return () => {};
  const ask = editor.getElementsAtPosition;
  let press = null; // what the button went down on: { id, point }, {} until the editor has asked
  const inside = (element, point) => hitElementItself({ point, element, threshold: 0.1, elementsMap: editor.scene.getNonDeletedElementsMap(), overrideShouldTestInside: true });
  const withEmpty = function getElementsAtPosition(x, y, options) {
    const hit = ask.call(this, x, y, options);
    if (hit.length || this.state.activeTool?.type !== "selection" || this.state.selectedLinearElement?.isEditing) return hit;
    const shape = emptyShapeAt(x, y, this.scene.getNonDeletedElements(), this.state, (element) => inside(element, [x, y]));
    if (shape && press && !press.id) press = { id: shape.id, point: [x, y] };
    return shape ? [shape] : hit;
  };
  editor.getElementsAtPosition = withEmpty;
  const onDown = () => { press = {}; };
  // On release the editor checks once more, by itself, that the press was on the shape and not just near it, or it lets
  // go of it again. It remembers its last answer about a shape: the one for the same shape filled in is yes.
  const onUp = () => {
    const shape = press?.id ? editor.scene.getNonDeletedElement(press.id) : null;
    if (shape) hitElementItself({ point: press.point, element: { ...shape, backgroundColor: "#000000" }, threshold: 0, elementsMap: editor.scene.getNonDeletedElementsMap() });
    press = null;
  };
  win.addEventListener("pointerdown", onDown, true);
  win.addEventListener("pointerup", onUp, true);
  return () => {
    win.removeEventListener("pointerdown", onDown, true);
    win.removeEventListener("pointerup", onUp, true);
    if (editor.getElementsAtPosition === withEmpty) delete editor.getElementsAtPosition;
  };
}

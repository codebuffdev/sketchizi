/**
 * Pure element transforms for Duplicate / Delete / Bring to Front. The Excalidraw scene writes (with the right
 * CaptureUpdateAction) live in spatialTextScene.js so these stay testable in plain Node.
 */
import { DUPLICATE_OFFSET } from "./spatialTextModel.js";

const nonce = () => Math.floor(Math.random() * 2147483647);

let idCounter = 0;
export function newElementId() {
  const c = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (c && typeof c.randomUUID === "function") return c.randomUUID().replace(/-/g, "").slice(0, 21);
  idCounter += 1;
  return `st${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const deepCopy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

/**
 * A duplicate has a new id, independent customData, no group/frame/binding relationships to the original,
 * and sits `offset` scene units down-right. Parent relationships that make no sense for a copy are dropped:
 * a duplicated free text must not stay bound to the original's container.
 */
export function cloneForDuplicate(element, { offset = DUPLICATE_OFFSET, now = Date.now() } = {}) {
  const copy = deepCopy(element);
  return {
    ...copy,
    id: newElementId(),
    x: (Number(element.x) || 0) + offset,
    y: (Number(element.y) || 0) + offset,
    seed: nonce(),
    version: 1,
    versionNonce: nonce(),
    updated: now,
    isDeleted: false,
    groupIds: [],
    frameId: null,
    boundElements: null,
    containerId: null,
    index: null,
  };
}

/** Move one element to the end of the list (top of the z-order). Other relative order is untouched. */
export function bringToFront(elements, id, now = Date.now()) {
  const list = [...elements];
  const at = list.findIndex((el) => el.id === id);
  if (at < 0 || at === list.length - 1) return { elements: list, changed: false };
  const [moved] = list.splice(at, 1);
  list.push({ ...moved, version: (Number(moved.version) || 0) + 1, versionNonce: nonce(), updated: now, index: null });
  return { elements: list, changed: true };
}

export function markDeleted(element, now = Date.now()) {
  return { ...element, isDeleted: true, version: (Number(element.version) || 0) + 1, versionNonce: nonce(), updated: now };
}

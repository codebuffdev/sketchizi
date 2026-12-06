import { svgToDataUrl } from "../iconStylePersistence.js";

let counter = 0;
export function svgFile(id, svg) {
  return { id, dataURL: svgToDataUrl(svg), mimeType: "image/svg+xml", created: 1, lastRetrieved: 1 };
}
export function imageEl(id, fileId, customData = {}, extra = {}) {
  return { id, type: "image", fileId, status: "saved", x: 10, y: 20, width: 48, height: 48, angle: 0, opacity: 100, version: 3, versionNonce: 111, isDeleted: false, groupIds: [], boundElements: null, customData, ...extra };
}
export function shapeEl(id, extra = {}) {
  return { id, type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", opacity: 100, version: 1, versionNonce: 1, isDeleted: false, groupIds: [], customData: undefined, ...extra };
}

/** Minimal Excalidraw-API stand-in with an undo stack that mirrors captureUpdate semantics. */
export function createFakeApi({ elements = [], files = {} } = {}) {
  const state = { elements: [...elements], files: { ...files }, history: [], redo: [], updates: 0, addFilesCalls: [] };
  const api = {
    state,
    getFiles: () => state.files,
    addFiles: (list) => { state.addFilesCalls.push(list.map((f) => f.id)); for (const f of list) state.files[f.id] = f; },
    getSceneElements: () => state.elements.filter((e) => !e.isDeleted),
    getSceneElementsIncludingDeleted: () => state.elements,
    getAppState: () => ({ scrollX: 0, scrollY: 0, zoom: { value: 1 } }),
    updateScene: ({ elements: next, captureUpdate }) => {
      if (!next) return;
      state.updates += 1;
      if (captureUpdate === "IMMEDIATELY") { state.history.push(state.elements); state.redo = []; }
      state.elements = next;
    },
    undo() { const prev = state.history.pop(); if (prev) { state.redo.push(state.elements); state.elements = prev; } },
    redo() { const next = state.redo.pop(); if (next) { state.history.push(state.elements); state.elements = next; } },
    byId: (id) => state.elements.find((e) => e.id === id),
  };
  return api;
}
export const CAPTURE = { captureUpdate: "IMMEDIATELY", neverCapture: "NEVER" };
export const nextId = (p = "id") => `${p}-${(counter += 1)}`;

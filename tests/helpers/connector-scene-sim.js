// Headless stand-in for the editor loop in SketchiziCanvas.jsx (no DOM, no Excalidraw).
//
//   scene change (drag / resize / text edit / undo ...)
//     -> optional "native" pass: what Excalidraw's own bound-arrow update does to connectors
//     -> onChange hook: reconcileConnectors(scene) -> applyReconcile -> updateScene(NEVER)
//     -> onChange again until the scene settles (the real editor re-enters via componentDidUpdate)
//
// The native pass models Excalidraw 0.18 `updateBoundElements` / `updateBoundPoint`: for a moved shape,
// every arrow in its `boundElements` has BOTH ends re-pointed (2-point arrows) at the bound shape's
// FOCUS POINT, and with `focus: 0, gap: 0` that focus point is the shape CENTRE, not the border.
import {
  applyReconcile, createConnectorMemory, makeBinding, reconcileConnectors, normalizeBounds,
} from "../../src/features/canvas/connectorBinding.js";
import { absolutePointsToPatch, getAbsolutePoints } from "../../src/features/canvas/arrowRouting.js";

let nextVersion = 1000;
const bump = (el, patch) => ({ ...el, ...patch, version: ++nextVersion });

export const rect = (id, x, y, w = 120, h = 80, extra = {}) => ({
  id, type: "rectangle", x, y, width: w, height: h, angle: 0, version: 1, isDeleted: false,
  backgroundColor: "transparent", roundness: null, boundElements: [], ...extra,
});
export const text = (id, x, y, w = 100, h = 25, extra = {}) => ({
  id, type: "text", x, y, width: w, height: h, angle: 0, version: 1, isDeleted: false, text: "label",
  originalText: "label", autoResize: true, textAlign: "left", containerId: null, backgroundColor: "transparent",
  boundElements: [], ...extra,
});
export function connector(id, type, from, to, sFrom, sTo, extra = {}) {
  const p0 = { x: from.x + sFrom.normalizedOffset.x * from.width, y: from.y + sFrom.normalizedOffset.y * from.height };
  const p1 = { x: to.x + sTo.normalizedOffset.x * to.width, y: to.y + sTo.normalizedOffset.y * to.height };
  const el = {
    id, type, angle: 0, version: 1, isDeleted: false, boundElements: null, elbowed: false, roundness: null,
    startBinding: makeBinding({ shapeId: from.id, ...sFrom }), endBinding: makeBinding({ shapeId: to.id, ...sTo }),
    ...absolutePointsToPatch([p0, p1]), ...extra,
  };
  // Lines keep a customData mirror of their bindings (restore strips the top-level fields on load).
  if (type === "line") el.customData = { connectorBinding: { start: el.startBinding, end: el.endBinding } };
  return el;
}
export const link = (shapes, arrow) => shapes.map((s) => {
  if (arrow.type !== "arrow") return s;
  const ids = [arrow.startBinding?.elementId, arrow.endBinding?.elementId];
  return ids.includes(s.id) ? { ...s, boundElements: [...(s.boundElements || []), { id: arrow.id, type: "arrow" }] } : s;
});

const centre = (el) => { const b = normalizeBounds(el); return { x: b.cx, y: b.cy }; };

/** Excalidraw's own bound-arrow update after `movedId` changed (modelled; see header). */
function nativeRepoint(scene, movedId) {
  const byId = new Map(scene.map((e) => [e.id, e]));
  const moved = byId.get(movedId);
  const arrows = new Set((moved?.boundElements || []).filter((b) => b.type === "arrow").map((b) => b.id));
  return scene.map((el) => {
    if (!arrows.has(el.id) || el.isDeleted || el.type !== "arrow" || el.elbowed) return el;
    const pts = getAbsolutePoints(el).map((p) => ({ ...p }));
    for (const [key, i] of [["startBinding", 0], ["endBinding", pts.length - 1]]) {
      const target = el[key] && byId.get(el[key].elementId);
      if (target && !target.isDeleted) pts[i] = centre(target);
    }
    return bump(el, absolutePointsToPatch(pts));
  });
}

export function createEditor(initial, { native = true } = {}) {
  const memory = createConnectorMemory();
  let scene = initial.map((e) => ({ ...e }));
  let selectedIds = [];
  let history = [];
  const settle = () => {
    for (let i = 0; i < 8; i += 1) {
      const r = reconcileConnectors(scene, { memory, activeIds: [], selectedIds });
      if (!r.patches.size && !r.shapePatches.size) return i;
      scene = applyReconcile(scene, r);
    }
    throw new Error("reconcile did not settle (infinite update loop)");
  };
  settle();
  const api = {
    get scene() { return scene; },
    get(id) { return scene.find((e) => e.id === id); },
    select(...ids) { selectedIds = ids; settle(); return api; },
    /** Apply a patch to one element (drag / resize / text edit), run the native pass, then the hook. */
    patch(id, patch, { runNative = native } = {}) {
      history.push(scene);
      scene = scene.map((e) => (e.id === id ? bump(e, typeof patch === "function" ? patch(e) : patch) : e));
      if (runNative) scene = nativeRepoint(scene, id);
      settle();
      return api;
    },
    move(id, dx, dy, opts) { return api.patch(id, (e) => ({ x: e.x + dx, y: e.y + dy }), opts); },
    /** Replace the whole scene (undo / redo / reload / paste) and let the hook run. */
    replace(next) { history.push(scene); scene = next; settle(); return api; },
    undo() { const prev = history.pop(); if (prev) { scene = prev; settle(); } return api; },
    settle,
  };
  return api;
}
export { getAbsolutePoints };

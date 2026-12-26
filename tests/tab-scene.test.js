import test from "node:test";
import assert from "node:assert/strict";
import { sceneOfTab } from "../src/features/workspace/tabScene.js";
import { createDiagramCache } from "../src/features/offline/diagramCache.js";

const box = (id, extra = {}) => ({ id, type: "rectangle", version: 1, versionNonce: 1, ...extra });
const api = (elements, files = {}) => ({ getSceneElementsIncludingDeleted: () => elements, getFiles: () => files });
const tab = { snapshot: { elements: [box("a")], files: { f: 1 } } };

test("the drawing of an open tab comes from the canvas, of any other tab from its snapshot", () => {
  assert.deepEqual(sceneOfTab(tab).elements.map(({ id }) => id), ["a"]);
  assert.deepEqual(sceneOfTab(tab, api([box("b")], { g: 2 })), { elements: [box("b")], files: { f: 1, g: 2 } });
});

test("a canvas that is still starting does not count as an emptied one, a deleted drawing does", () => {
  assert.deepEqual(sceneOfTab(tab, api([])).elements.map(({ id }) => id), ["a"]);
  assert.deepEqual(sceneOfTab(tab, api([box("a", { isDeleted: true })])).elements, [box("a", { isDeleted: true })]);
  assert.deepEqual(sceneOfTab(null), { elements: [], files: {} });
});

test("a file opened before it is known who is signed in still has a starting point for a merge", async () => {
  const cache = createDiagramCache({ store: {}, outbox: {} });
  const noted = [];
  const tracked = createDiagramCache({ store: {}, outbox: {}, baseTracker: { note: (...args) => noted.push(args) } });
  const record = { id: "d1", revision: 4, document: { elements: [box("a")], extensions: {} } };
  assert.equal(await cache.read({ scope: null, id: "d1", fetchRemote: async () => record }), record);
  await tracked.read({ scope: null, id: "d1", fetchRemote: async () => record });
  assert.deepEqual([noted[0][0], noted[0][1], noted[0][2].elements.length], ["d1", 4, 1]);
});

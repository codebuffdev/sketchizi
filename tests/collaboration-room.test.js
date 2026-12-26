import test from "node:test";
import assert from "node:assert/strict";
import { orderByFractionalIndex, syncInvalidIndices } from "@excalidraw/element";
import { inRoomOrder, mergeInRoomOrder } from "../src/features/collaboration/roomOrder.js";
import { createCursorStore, toCanvasPoint, toScreenPoint } from "../src/features/collaboration/cursorStore.js";
import { forgetRoom, rememberRoom, roomToResume } from "../src/features/collaboration/roomResume.js";
import { createLiveStroke, createFreeDrawElementFromSamples, finishLiveStroke } from "../src/features/canvas/freeDrawEngine.js";

const shape = (id, index, version = 3) => ({ id, index, version, versionNonce: 7, updated: 1, type: "rectangle", isDeleted: false });
// What Excalidraw's reconcileElements does with the order.
const merge = (local, remote) => {
  const byId = new Map(local.map((e) => [e.id, e]));
  for (const e of remote) if (!byId.has(e.id) || byId.get(e.id).version < e.version) byId.set(e.id, e);
  return syncInvalidIndices(orderByFractionalIndex([...byId.values()]));
};
const ids = (elements) => elements.map((e) => e.id).join("");

test("shapes that took the same place end in the same order for everyone, whatever arrived first, and are not edited by it", () => {
  const orders = [["p", "q", "r"], ["p", "r", "q"], ["q", "p", "r"], ["q", "r", "p"], ["r", "p", "q"], ["r", "q", "p"]];
  const results = orders.map((order, n) => {
    let scene = [];
    // Ids differ per run: the places are remembered per shape.
    for (const id of order) scene = mergeInRoomOrder(scene, inRoomOrder([shape(id + n, "a1")]), merge);
    assert.ok(scene.every((e) => e.version === 3 && e.versionNonce === 7), "a settled place is not an edit");
    assert.equal(new Set(scene.map((e) => e.index)).size, 3);
    return ids(scene).replaceAll(String(n), "");
  });
  assert.deepEqual([...new Set(results)], ["pqr"]);
});

test("someone who joins later gets the shapes in stacking order, not in the order they were made", () => {
  assert.equal(ids(inRoomOrder([shape("x", "a3"), shape("y", "a1"), shape("z", "a2")])), "yzx");
});

test("an edited shape goes by the place that was sent with the edit", () => {
  let scene = mergeInRoomOrder([], inRoomOrder([shape("e1", "a1")]), merge);
  scene = mergeInRoomOrder(scene, inRoomOrder([shape("e2", "a1"), shape("e3", "a2")]), merge);
  scene = mergeInRoomOrder(scene, inRoomOrder([shape("e1", "a5", 4)]), merge);
  assert.equal(ids(scene), "e2e3e1");
});

test("a pointer shows at the same spot of the drawing whatever each person's pan and zoom", () => {
  const mine = { scrollX: 100, scrollY: -50, zoom: { value: 2 }, offsetLeft: 10, offsetTop: 20 };
  const theirs = { scrollX: -30, scrollY: 0, zoom: { value: 0.5 }, offsetLeft: 0, offsetTop: 0 };
  const point = toCanvasPoint(410, 220, mine);
  assert.deepEqual(point, { x: 100, y: 150 });
  assert.deepEqual(toScreenPoint(point, theirs), { x: 35, y: 75 });
});

test("the list of people replaces the pointers and leaves out who is gone", () => {
  const store = createCursorStore();
  store.set("old", { x: 1, y: 1 });
  store.replace([{ participantId: "a", status: "connected", cursor: { x: 2, y: 3 } }, { participantId: "b", status: "disconnected", cursor: { x: 4, y: 4 } }]);
  assert.deepEqual([store.get("old"), store.get("a"), store.get("b")], [null, { x: 2, y: 3 }, null]);
});

test("a refresh goes back to the room, but not to another one, and not when it is too late", () => {
  const values = new Map();
  const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v), removeItem: (k) => values.delete(k) };
  const back = (addressRoomId, now) => roomToResume({ addressRoomId, storage, now })?.roomId || null;
  rememberRoom({ roomId: "R", tabId: "t", name: "Gus", role: "joinee" }, storage, 0);
  assert.deepEqual([back("R", 1000), back("", 1000), back("other", 1000), back("R", 11 * 60_000)], ["R", null, null, null]);
  rememberRoom({ roomId: "R", tabId: "t", name: "Hana", role: "host" }, storage, 0);
  assert.deepEqual([back("", 1000), back("R", 1000), back("other", 1000), back("", 56_000)], ["R", "R", null, null]);
  forgetRoom(storage);
  assert.equal(back("", 1000), null);
});

test("a stroke that others saw while it was drawn is finished as the same element, newer than what they have", () => {
  const appState = { zoom: { value: 1 }, scrollX: 0, scrollY: 0, currentItemStrokeWidth: 2, currentItemStrokeColor: "#000", currentItemOpacity: 100 };
  const samples = [0, 5, 10, 15].map((x) => ({ clientX: x, clientY: x, pressure: 0.5, pointerType: "mouse" }));
  const session = { appState, samples: samples.slice(0, 3), steady: false };
  const below = [{ ...shape("below", "a1") }];
  const first = createLiveStroke(session, below), second = createLiveStroke(session, below);
  assert.equal(second.id, first.id);
  assert.equal(second.version, first.version + 1);
  assert.ok(first.index > "a1" && second.index === first.index);
  const done = finishLiveStroke(createFreeDrawElementFromSamples(samples, appState), session);
  assert.deepEqual([done.id, done.index, done.version, done.points.length], [first.id, first.index, second.version + 1, 4]);
  const alone = createFreeDrawElementFromSamples(samples, appState);
  assert.equal(finishLiveStroke(alone, { samples }), alone);
});

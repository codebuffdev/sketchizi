import test from "node:test";
import assert from "node:assert/strict";
import { applyReconcile, bendTo, createConnectorMemory, getBindingChanges, getConnectionPorts, isConnectableShape, partIds, projectOntoBorder, readConnectorBindings, reconcileConnectors, resolveConnectorEnds, resolvePathTarget } from "../src/features/canvas/connectorBinding.js";
import { isPathTarget, nearestOnPath, pointOnPath } from "../src/features/canvas/pathTarget.js";
import { getAbsolutePoints, isOrthogonalPath } from "../src/features/canvas/arrowRouting.js";
import { buildPresetSkeleton } from "../src/features/canvas/presetShapes.js";

const base = { version: 1, angle: 0, isDeleted: false, groupIds: [], boundElements: [], backgroundColor: "transparent" };
const box = (id, x, y, width = 100, height = 60) => ({ ...base, id, type: "rectangle", x, y, width, height });
const path = (id, type, from, ...to) => ({ ...base, id, type, x: from[0], y: from[1], width: Math.abs(to.at(-1)[0] - from[0]), height: Math.abs(to.at(-1)[1] - from[1]), points: [[0, 0], ...to.map(([x, y]) => [x - from[0], y - from[1]])], startBinding: null, endBinding: null });
const ends = (el) => { const points = getAbsolutePoints(el); return [points[0], points.at(-1)].map(({ x, y }) => [Math.round(x), Math.round(y)]); };
const snap = (points, scene, options = {}) => resolveConnectorEnds(points.map(([x, y]) => ({ x, y })), scene.filter(isConnectableShape), { type: "arrow", scene, ...options });
/** The scene with `id` attached where its ends now lie. */
function attach(scene, id) {
  const one = scene.find((el) => el.id === id);
  const snaps = resolveConnectorEnds(getAbsolutePoints(one), scene.filter((el) => el.id !== id && isConnectableShape(el)), { type: one.type, excludeIds: [id], scene });
  let next = one;
  for (const which of ["start", "end"]) next = { ...next, ...getBindingChanges(next, which, snaps[which], scene).patch };
  return scene.map((el) => (el.id === id ? next : el));
}
const settle = (scene, memory) => applyReconcile(scene, reconcileConnectors(scene, { memory }));
const shift = (scene, id, dx, dy) => scene.map((el) => (el.id === id ? { ...el, x: el.x + dx, y: el.y + dy, version: el.version + 1 } : el));
const byId = (scene, id) => scene.find((el) => el.id === id);

test("a place on a line is kept as a share of its length, on bent, curved and turned lines alike", () => {
  const bent = path("l", "line", [0, 0], [100, 0], [100, 100]);
  assert.deepEqual(pointOnPath(bent, 0.75), { x: 100, y: 50 });
  assert.equal(nearestOnPath(bent, { x: 104, y: 50 }, 10).share, 0.75);
  assert.equal(nearestOnPath(bent, { x: 140, y: 50 }, 10), null);
  const curved = { ...bent, roundness: { type: 2 } }, turned = { ...bent, angle: Math.PI / 2 };
  for (const one of [curved, turned]) { const at = pointOnPath(one, 0.3), back = nearestOnPath(one, at, 10); assert.ok(Math.abs(back.share - 0.3) < 1e-6 && back.distance < 1e-6); }
  assert.ok(pointOnPath(curved, 0.3).y < 0, "a curve swings out of its points");
});

test("an arrow attaches to a line or another arrow; its middle and ends pull a little", () => {
  for (const type of ["line", "arrow"]) {
    const scene = [path("target", type, [300, 0], [300, 200])];
    assert.deepEqual([snap([[0, 60], [295, 60]], scene).end.x, snap([[0, 60], [295, 60]], scene).end.normalizedOffset.x], [300, 0.3]);
    assert.equal(snap([[0, 96], [306, 96]], scene).end.normalizedOffset.x, 0.5, "past the line by a little as well");
    assert.equal(snap([[300, 205], [500, 300]], scene).start.normalizedOffset.x, 1);
    assert.equal(snap([[0, 60], [280, 60]], scene).end, null);
    assert.equal(snap([[294, 20], [296, 120]], scene).end, null, "one that runs beside it is not attached");
    assert.equal(snap([[0, 60], [295, 60]], scene, { bypass: true }).end, null);
  }
});

test("shapes come before lines, and plain lines are attached to lines only when they come from something", () => {
  const scene = [box("a", 0, 0), box("b", 300, 0), path("first", "arrow", [100, 30], [300, 30])];
  assert.equal(snap([[200, 200], [296, 40]], scene).end.shapeId, "b");
  const line = { type: "line" };
  assert.equal(snap([[200, 200], [200, 33]], scene, line).end, null);
  assert.equal(snap([[50, 60], [150, 33]], scene, line).end.shapeId, "first");
});

test("an arrow on an arrow on a box follows when the box moves, in one pass, and comes back", () => {
  let scene = [box("a", 0, 0), box("b", 300, 0), path("first", "arrow", [100, 30], [300, 30]), box("c", 150, 300), path("second", "arrow", [200, 300], [200, 30])];
  scene = attach(attach(scene, "first"), "second");
  assert.equal(readConnectorBindings(byId(scene, "second")).end.elementId, "first");
  assert.equal(byId(scene, "second").endBinding, null, "Excalidraw is told nothing it cannot hold");
  const memory = createConnectorMemory();
  scene = settle(scene, memory);
  const before = ends(byId(scene, "second"));
  scene = settle(shift(scene, "b", 0, 100), memory);
  const first = byId(scene, "first"), middle = pointOnPath(first, 0.5);
  assert.deepEqual(ends(byId(scene, "second"))[1], [Math.round(middle.x), Math.round(middle.y)]);
  assert.equal(reconcileConnectors(scene, { memory }).patches.size, 0, "nothing is left to do");
  scene = settle(shift(scene, "b", 0, -100), memory);
  assert.deepEqual(ends(byId(scene, "second")), before);
});

test("copies hold on to the copied line, and two arrows never hold on to each other", () => {
  let scene = [path("line", "line", [300, 0], [300, 200]), path("arrow", "arrow", [0, 60], [300, 60])];
  scene = attach(scene, "arrow");
  const memory = createConnectorMemory();
  scene = settle(scene, memory);
  const copies = scene.map((el) => ({ ...el, id: `${el.id}2`, y: el.y + 300 }));
  scene = settle([...scene, ...copies], memory);
  assert.equal(readConnectorBindings(byId(scene, "arrow2")).end.elementId, "line2");
  const two = attach([path("x", "arrow", [0, 50], [100, 50]), path("y", "arrow", [100, 0], [100, 200])], "x");
  assert.equal(readConnectorBindings(byId(two, "x")).end.elementId, "y");
  assert.equal(resolvePathTarget({ x: 50, y: 52 }, { x: 50, y: 200 }, { excludeIds: ["y"], scene: two }), null);
  const loop = two.map((el) => (el.id === "y" ? { ...el, customData: { connectorBinding: { end: { elementId: "x", side: null, normalizedOffset: { x: 0.5, y: 0 } } } } } : el));
  assert.equal(reconcileConnectors(loop, { memory: createConnectorMemory() }).patches.size, 0);
});

test("an elbow arrow keeps its right angles when an end of it is moved", () => {
  for (const points of [[[0, 0], [100, 0]], [[0, 0], [50, 0], [50, 80]], [[0, 0], [50, 0], [50, 80], [120, 80]]]) {
    const way = points.map(([x, y]) => ({ x, y }));
    for (const index of [0, way.length - 1]) {
      const bent = bendTo(way, index, { x: 170, y: 33 });
      assert.ok(isOrthogonalPath(bent));
      assert.deepEqual(index ? bent.at(-1) : bent[0], { x: 170, y: 33 });
    }
  }
});

test("every shape of the dock can be connected on its real outline; lids and heads belong to the whole", () => {
  for (const kind of ["triangle", "hexagon", "funnel", "cylinder", "cloud", "person", "queue", "document", "speech-bubble"]) {
    const parts = buildPresetSkeleton(kind, { cx: 400, cy: 300, width: 200, height: 160 }).map((el, index) => ({ ...base, id: `${kind}${index}`, width: 200, height: 160, ...el, groupIds: ["g"] }));
    const body = parts.at(-1), ports = Object.fromEntries(getConnectionPorts(body).map((port) => [port.side, port]));
    assert.ok(isConnectableShape(body) && !isPathTarget(body), kind);
    assert.deepEqual([...partIds(parts)], parts.slice(0, -1).map(({ id }) => id));
    assert.ok(Math.abs(ports.top.y - 220) < 12, `${kind} top ${ports.top.y}`);
    assert.ok(ports.bottom.y > 340 && ports.bottom.y < 381, `${kind} bottom ${ports.bottom.y}`);
    for (const side of ["left", "right"]) assert.ok(Math.abs(projectOntoBorder(body, ports[side]).signed) < 0.5, `${kind} ${side}`);
    const into = resolveConnectorEnds([{ x: 0, y: 300 }, { x: 400, y: 300 }], [body], { type: "arrow", scene: parts }).end;
    assert.equal(into?.shapeId, body.id, `${kind} from the left`);
    for (const [x, y] of [[0, 600], [800, 600], [0, 20], [800, 20]]) {
      const end = resolveConnectorEnds([{ x, y }, { x: 400, y: 306 }], [body], { type: "arrow", scene: parts }).end;
      const before = { x: end.x + (x - end.x) * 0.03, y: end.y + (y - end.y) * 0.03 };
      assert.ok(projectOntoBorder(body, before).signed > 0, `${kind} from ${x},${y} stops at the outside`);
    }
  }
});

test("a web page is a box like any other", () => assert.ok(isConnectableShape({ ...box("w", 0, 0), type: "embeddable" })));

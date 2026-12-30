import test from "node:test";
import assert from "node:assert/strict";
import { HOME_KEY, getConnectionPorts, isConnectableShape, resolveConnectorEnd, resolveConnectorEnds, routeConnector, settleSnaps } from "../src/features/canvas/connectorBinding.js";
import { connector, createEditor, getAbsolutePoints, link, rect, text } from "./helpers/connector-scene-sim.js";

const P = (x, y) => ({ x, y });
const RIGHT = { side: "right", normalizedOffset: { x: 1, y: 0.5 } };
const LEFT = { side: "left", normalizedOffset: { x: 0, y: 0.5 } };
const BOTTOM = { side: "bottom", normalizedOffset: { x: 0.5, y: 1 } };
const TOP = { side: "top", normalizedOffset: { x: 0.5, y: 0 } };
const scene = (kind, a, b, from = RIGHT, to = LEFT) => createEditor([...link([a, b], connector("c", kind, a, b, from, to)), connector("c", kind, a, b, from, to)]);
const ends = (ed) => getAbsolutePoints(ed.get("c")).map((p) => [Math.round(p.x), Math.round(p.y)]);
const sides = (ed) => [ed.get("c").startBinding.side, ed.get("c").endBinding.side];
const snaps = (points, shapes, options = {}) => { const r = resolveConnectorEnds(points, shapes, { scene: shapes, ...options }); return [r.start && `${r.start.shapeId} ${r.start.side}`, r.end && `${r.end.shapeId} ${r.end.side}`]; };

for (const kind of ["arrow", "line"]) {
  test(`${kind}: a box carried round another one is always met on the side that faces it, and back again`, () => {
    const ed = scene(kind, rect("A", 400, 300), rect("B", 800, 300));
    const start = ends(ed);
    ed.move("B", -400, 300); // below
    assert.deepEqual([sides(ed), ends(ed)], [["bottom", "top"], [[460, 380], [460, 600]]]);
    ed.move("B", -400, -300); // to the left
    assert.deepEqual([sides(ed), ends(ed)], [["left", "right"], [[400, 340], [120, 340]]]);
    ed.move("B", 400, -300); // above
    assert.deepEqual([sides(ed), ends(ed)], [["top", "bottom"], [[460, 300], [460, 80]]]);
    ed.move("B", 400, 300);
    assert.deepEqual([sides(ed), ends(ed)], [["right", "left"], start]);
    assert.equal(ed.get("c").customData?.[HOME_KEY], undefined, "back where it was chosen: nothing left to note");
  });
}

test("two boxes nearly level get a level line; far from level it goes from middle to middle", () => {
  const ed = scene("arrow", rect("A", 0, 0), rect("B", 400, 0));
  ed.move("B", 0, 12);
  assert.deepEqual(ends(ed), [[120, 46], [400, 46]]);
  ed.move("B", 0, 100);
  assert.deepEqual(ends(ed), [[120, 40], [400, 152]]);
  ed.move("B", 0, -112);
  assert.deepEqual(ends(ed), [[120, 40], [400, 40]]);
});

test("a chosen way is kept while it works: a tree stays top to bottom, however wide", () => {
  const ed = scene("arrow", rect("A", 400, 0), rect("B", 400, 200), BOTTOM, TOP);
  ed.move("B", 300, 0);
  assert.deepEqual(sides(ed), ["bottom", "top"]);
});

test("a place off the middle stays where it was put, until its side faces away; then it comes back", () => {
  const low = { side: "right", normalizedOffset: { x: 1, y: 0.9 } };
  const ed = scene("arrow", rect("A", 400, 0), rect("B", 800, 0), low, LEFT);
  ed.move("B", 0, 20);
  assert.deepEqual(ends(ed)[0], [520, 72]);
  ed.move("B", -800, 0);
  assert.deepEqual(sides(ed), ["left", "right"]);
  ed.move("B", 800, 0);
  assert.deepEqual(ends(ed)[0], [520, 72]);
});

test("moved together, reopened, or bent by hand: nothing is changed", () => {
  const [a, b] = [rect("A", 0, 0), rect("B", 400, 10)];
  const ed = scene("arrow", a, b);
  assert.deepEqual(ends(ed), [[120, 40], [400, 50]], "an old drawing opens as it was");
  ed.replace(ed.scene.map((el) => ({ ...el, x: el.x + 50, y: el.y + 30, version: el.version + 1 })));
  assert.deepEqual(ends(ed), [[170, 70], [450, 80]]);
  const bent = connector("c", "arrow", a, b, RIGHT, LEFT);
  bent.points = [[0, 0], [100, -80], [280, 10]];
  const curved = createEditor([...link([a, b], bent), bent]);
  curved.move("B", -900, 0);
  assert.deepEqual(sides(curved), ["right", "left"]);
});

test("an arrow drawn from inside one box into another is joined to both; so is a line", () => {
  const [a, b] = [rect("A", 0, 0, 300, 200), rect("B", 700, 0, 300, 200)];
  assert.deepEqual(snaps([P(150, 100), P(850, 100)], [a, b]), ["A right", "B left"]);
  assert.deepEqual(snaps([P(150, 100), P(850, 100)], [a, b], { type: "line" }), ["A right", "B left"]);
  assert.deepEqual(snaps([P(150, 100), P(500, 100)], [a], { type: "line" }), [null, null], "a sketch that leaves a box");
});

test("an arrow that stops a little short of a box it points at reaches it; past it, or a line, does not", () => {
  const b = rect("B", 400, 0);
  assert.deepEqual(snaps([P(100, 40), P(374, 40)], [b]), [null, "B left"]);
  assert.deepEqual(snaps([P(100, 40), P(360, 40)], [b]), [null, null]);
  assert.deepEqual(snaps([P(100, 40), P(374, 40)], [b], { type: "line" }), [null, null]);
  assert.deepEqual(snaps([P(374, 300), P(374, 40)], [b]), [null, null]);
  assert.deepEqual(snaps([P(100, 40), P(374, 40)], [b], { bypass: true }), [null, null]);
});

test("an area with things in it can still be drawn across", () => {
  const area = rect("Area", 0, 0, 260, 260);
  assert.deepEqual(snaps([P(130, 130), P(600, 130)], [area]), ["Area right", null]);
  assert.deepEqual(snaps([P(130, 130), P(600, 130)], [area, text("t", 20, 20)]), [null, null]);
});

test("the end of an arrow dropped into a box by its handle attaches", () => {
  const b = rect("B", 400, 0, 300, 200);
  assert.equal(resolveConnectorEnd(P(520, 100), P(100, 100), [b], { type: "arrow" }).side, "left");
  assert.equal(resolveConnectorEnd(P(680, 100), P(1500, 100), [rect("Big", 0, 0, 1000, 700)], { type: "arrow" }), null);
});

test("drawn between nearly level boxes it is level at once; round and diamond sides are met on their outline", () => {
  const [a, b] = [rect("A", 0, 0), rect("B", 400, 16)];
  const points = [P(120, 40), P(400, 56)];
  const r = settleSnaps(points, resolveConnectorEnds(points, [a, b], {}), [a, b]);
  assert.deepEqual([r.start.x, r.start.y, r.end.x, r.end.y].map(Math.round), [120, 48, 400, 48]);
  assert.deepEqual(r.start.home, { x: 1, y: 0.5 });
  const way = routeConnector({ shape: { ...a, type: "diamond" }, offset: P(1, 0.5) }, { shape: b, offset: P(0, 0.5) });
  assert.ok(Math.abs(way.start.offset.y - 0.6) < 1e-6 && Math.abs(way.start.offset.x - 0.9) < 1e-6);
});

/* ---------- icons ---------- */

const icon = (id, x, y, extra = {}) => ({ ...rect(id, x, y, 64, 64), type: "image", groupIds: [`g-${id}`], customData: { diagramIcon: true, iconId: "aws-s3" }, ...extra });
const named = (id, x, y, height = 20) => [icon(id, x, y), { ...text(`${id}-name`, x - 18, y + 72, 100, height), groupIds: [`g-${id}`], customData: { iconLabel: true } }];

test("icons can be connected; photos and the pictures inside a Kubernetes card cannot", () => {
  assert.ok(isConnectableShape(icon("i1", 0, 0)));
  assert.ok(isConnectableShape(icon("i2", 0, 0, { customData: { iconMetadata: { source: "custom" } } })));
  assert.equal(isConnectableShape(icon("i3", 0, 0, { customData: undefined })), false);
  assert.equal(isConnectableShape(icon("i4", 0, 0, { customData: { diagramIcon: true, kubernetesManifestResource: {} } })), false);
});

test("an arrow meets an icon at the middle of a side, just short of the picture, also when dropped on it", () => {
  const i = icon("j1", 400, 0);
  for (const end of [P(385, 20), P(432, 32), P(405, 50)]) {
    const snap = resolveConnectorEnds([P(100, 32), end], [i]).end;
    assert.deepEqual([snap.side, snap.x, snap.y], ["left", 394, 32]);
  }
});

test("carried round, an icon is met above, beside, and below its name; a longer name pushes the arrow down", () => {
  const A = rect("A", 0, 0);
  const parts = named("k1", 400, 8);
  const [k] = parts;
  const c = connector("c", "arrow", A, k, RIGHT, LEFT);
  const ed = createEditor([...link([A, k], c), parts[1], c]);
  const place = (dx, dy) => ed.replace(ed.scene.map((el) => (el.id.startsWith("k1") ? { ...el, x: el.x + dx, y: el.y + dy, version: el.version + 1 } : el)));
  place(0, 0);
  place(-372, -300); // above the box
  assert.deepEqual(sides(ed), ["top", "bottom"]);
  assert.deepEqual(ends(ed), [[60, 0], [60, -194]], "just under the name, which ends at -200");
  ed.replace(ed.scene.map((el) => (el.id === "k1-name" ? { ...el, height: 40, version: el.version + 1 } : el)));
  assert.deepEqual(ends(ed)[1], [60, -174]);
  place(0, 600); // below: on top of the picture
  assert.deepEqual([sides(ed), ends(ed)[1]], [["bottom", "top"], [60, 302]]);
  assert.equal(getConnectionPorts(ed.get("k1")).find((port) => port.side === "bottom").y, 308 + 64 + 48 + 6);
});

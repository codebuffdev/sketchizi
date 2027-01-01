import test from "node:test";
import { absolutePointsToPatch } from "../src/features/canvas/arrowRouting.js";
import { presetPoints } from "../src/features/canvas/presetShapes.js";
import assert from "node:assert/strict";
import { HOME_KEY, getBindingChanges, getConnectionPorts, isConnectableShape, outlineLabelIds, readConnectorBindings, resolveConnectorEnd, resolveConnectorEnds, resolveSmartBinding, routeConnector, settleSnaps } from "../src/features/canvas/connectorBinding.js";
import { connector, createEditor, getAbsolutePoints, link, rect, text } from "./helpers/connector-scene-sim.js";

const P = (x, y) => ({ x, y });
const RIGHT = { side: "right", normalizedOffset: { x: 1, y: 0.5 } };
const LEFT = { side: "left", normalizedOffset: { x: 0, y: 0.5 } };
const BOTTOM = { side: "bottom", normalizedOffset: { x: 0.5, y: 1 } };
const TOP = { side: "top", normalizedOffset: { x: 0.5, y: 0 } };
const scene = (kind, a, b, from = RIGHT, to = LEFT) => createEditor([...link([a, b], connector("c", kind, a, b, from, to)), connector("c", kind, a, b, from, to)]);
const ends = (ed) => getAbsolutePoints(ed.get("c")).map((p) => [Math.round(p.x), Math.round(p.y)]);
const sides = (ed) => { const { start, end } = readConnectorBindings(ed.get("c")); return [start.side, end.side]; };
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

test("icons can be connected; the pictures inside a Kubernetes card cannot", () => {
  assert.ok(isConnectableShape(icon("i1", 0, 0)));
  assert.ok(isConnectableShape(icon("i2", 0, 0, { customData: { iconMetadata: { source: "custom" } } })));
  assert.equal(isConnectableShape(icon("i4", 0, 0, { customData: { diagramIcon: true, kubernetesManifestResource: {} } })), false);
});

const photo = (id, x, y, width, height, extra = {}) => ({ ...rect(id, x, y, width, height), type: "image", customData: undefined, ...extra });
const imported = { customData: { iconMetadata: { source: "custom" }, iconStyle: {} } }; // what a small PNG file is marked with

test("a screenshot is not an icon, however small its file: an arrow ends at the spot it was put on", () => {
  for (const extra of [{}, imported]) {
    const strip = photo("s", 0, 300, 1000, 60, extra);
    for (const at of [P(740, 330), P(740, 302), P(8, 355)]) {
      const { start, end } = resolveConnectorEnds([P(300, 20), P(600, 100), at], [strip], { scene: [strip] });
      assert.equal(start, null);
      assert.deepEqual([end.shapeId, end.side, Math.round(end.x), Math.round(end.y)], ["s", null, at.x, at.y]);
      const one = resolveConnectorEnd(at, P(600, 100), [strip], { scene: [strip], type: "arrow" });
      assert.deepEqual([one.shapeId, one.x, one.y], ["s", at.x, at.y]);
    }
    const short = resolveConnectorEnds([P(700, 100), P(740, 294)], [strip], { scene: [strip] }).end;
    assert.deepEqual([Math.round(short.x), Math.round(short.y)], [740, 300], "just short of it: on the border, where it points");
  }
});

test("the spot in a picture is kept when the picture moves, grows or the other end moves", () => {
  const a = rect("a", 0, 0, 100, 60), strip = photo("s", 300, 300, 1000, 60);
  const ed = createEditor([a, strip, { ...connector("c", "arrow", a, strip, BOTTOM, { side: null, normalizedOffset: { x: 0.75, y: 0.5 } }) }]);
  ed.move?.("s", 50, 40);
  const end = () => ends(ed)[1];
  assert.deepEqual(end(), [1100, 370]);
  ed.move?.("a", 2000, 500);
  assert.deepEqual(end(), [1100, 370], "no change of side: it has none");
});

test("on a picture: shapes drawn on it come first, arrows within it stay free, and plain lines are not attached", () => {
  const strip = photo("s", 0, 0, 800, 400), mark = rect("m", 500, 100, 120, 80), all = [strip, mark];
  assert.match(snaps([P(900, 600), P(560, 140)], all)[1], /^m (bottom|right)$/);
  assert.deepEqual(snaps([P(900, 600), P(560, 140)], all), snaps([P(900, 600), P(560, 140)], [mark]), "as if the picture were not there");
  assert.deepEqual(snaps([P(50, 300), P(300, 350)], [strip]), [null, null]);
  assert.deepEqual(snaps([P(-200, 300), P(300, 350)], [strip], { type: "line" }), [null, null]);
  assert.deepEqual(snaps([P(-200, -3), P(780, -3)], [strip], { type: "line" }), [null, null]);
  const far = rect("r", -400, 250, 100, 60);
  assert.equal(snaps([P(-300, 280), P(300, 350)], [strip, far], { type: "line" })[1], "s null");
  const card = rect("card", -50, -50, 900, 500, { backgroundColor: "#fff" });
  assert.equal(snaps([P(1000, 100), P(400, 200)], [card, strip])[1], "s null", "a picture on a filled box");
  const part = { groupIds: ["g"] };
  assert.equal(snaps([P(1000, 100), P(400, 200)], [{ ...card, ...part }, { ...strip, ...part }])[1]?.split(" ")[0], "card", "but not when it is a part of that box");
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

/* ---------- triangles and hexagons ---------- */

const outline = (kind, id, x, y, w = 120, h = 80, extra = {}) => ({
  ...rect(id, x, y + (kind === "triangle" ? h : 0), w, h), type: "line", points: presetPoints(kind, w, h), customData: { presetShape: kind }, ...extra,
});
const portsOfShape = (shape) => Object.fromEntries(getConnectionPorts(shape).map(({ side, x, y }) => [side, [Math.round(x), Math.round(y)]]));

test("triangles and hexagons can be connected, on their real outline; a plain line is no shape", () => {
  assert.deepEqual(portsOfShape(outline("triangle", "t1", 100, 100)), { top: [160, 100], right: [190, 140], bottom: [160, 180], left: [130, 140] });
  const hexagon = outline("hexagon", "h1", 100, 100);
  assert.deepEqual(portsOfShape(hexagon), { top: [160, 100], right: [220, 140], bottom: [160, 180], left: [100, 140] });
  const turned = portsOfShape({ ...hexagon, angle: Math.PI / 2 });
  assert.deepEqual(turned.top, [200, 140]);
  assert.equal(isConnectableShape({ ...hexagon, customData: {}, points: [[0, 0], [50, 20], [120, 80]] }), false);
  assert.equal(isConnectableShape(outline("funnel", "f1", 0, 0)), true);
  // The empty corner of the box around a triangle is not the triangle.
  assert.equal(resolveSmartBinding({ x: 102, y: 102 }, [outline("triangle", "t2", 100, 100)]), null);
});

test("an arrow between a box and a triangle: its own record only, follows, survives undo and leaves with the shape", () => {
  for (const type of ["arrow", "line"]) {
    const A = rect("A", 0, 0); const T = outline("triangle", "T", 400, 0);
    const snaps = resolveConnectorEnds([P(60, 40), P(460, 50)], [A, T], { type, scene: [A, T] });
    assert.deepEqual([snaps.start.side, snaps.end.side, snaps.end.x, snaps.end.y], ["right", "left", 430, 40]);
    let c = { ...connector("c", type, A, A, RIGHT, LEFT), ...absolutePointsToPatch([snaps.start.point, snaps.end.point]), startBinding: null, endBinding: null, customData: {} };
    for (const which of ["start", "end"]) c = { ...c, ...getBindingChanges(c, which, snaps[which], [A, T]).patch };
    if (type === "arrow") assert.equal(c.endBinding, null, "Excalidraw cannot bind to a line");
    assert.equal(readConnectorBindings(c).end.elementId, "T");
    const ed = createEditor([A, T, c]);
    ed.replace(ed.scene);
    assert.deepEqual(ends(ed), [[120, 40], [430, 40]]);
    const move = (x, y) => ed.replace(ed.scene.map((el) => (el.id === "T" ? { ...el, x: el.x + x, y: el.y + y, version: el.version + 1 } : el)));
    move(-400, 300);
    assert.deepEqual([sides(ed), ends(ed)], [["bottom", "top"], [[60, 80], [60, 300]]]);
    move(400, -300);
    assert.deepEqual(ends(ed), [[120, 40], [430, 40]]);
    assert.ok(!(ed.get("T").boundElements || []).length);
    ed.replace(ed.scene.filter((el) => el.id !== "T"));
    assert.equal(readConnectorBindings(ed.get("c")).end, null);
  }
});

test("moving an arrow from a triangle to a box forgets the triangle", () => {
  const T = outline("triangle", "T", 400, 0); const A = rect("A", 0, 0); const B = rect("B", 400, 200);
  let c = { ...connector("c", "arrow", A, B, RIGHT, LEFT) };
  c = { ...c, ...getBindingChanges(c, "end", { shapeId: "T", ...LEFT }, [A, B, T]).patch };
  c = { ...c, ...getBindingChanges(c, "end", { shapeId: "B", ...LEFT }, [A, B, T]).patch };
  assert.equal(c.endBinding.elementId, "B");
  assert.equal(c.customData.connectorBinding, undefined);
});

test("the words on a hexagon belong to it, unless other things lie in it as well", () => {
  const H = outline("hexagon", "H", 0, 0, 300, 200); const words = text("w", 100, 90);
  assert.deepEqual([...outlineLabelIds([H, words])], ["w"]);
  assert.deepEqual([...outlineLabelIds([H, words, rect("in", 100, 20, 40, 30)])], []);
  const snap = resolveConnectorEnds([P(-300, 100), P(120, 100)], [H], { scene: [H, words] }).end;
  assert.deepEqual([snap.shapeId, snap.side], ["H", "left"]);
});

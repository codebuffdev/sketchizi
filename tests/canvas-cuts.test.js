import assert from "node:assert/strict";
import test from "node:test";
import { MIN_CUT, autoCuts, cutNames, dragCut, isBigCanvas, loadCuts, mapArea, moveCut, orderCuts, outsideCuts, saveCuts, settleCuts, touchCut } from "../src/features/notion/canvasCuts.js";

let n = 0;
const box = (x, y, width = 190, height = 76, more = {}) => ({ id: `b${n += 1}`, type: "rectangle", x, y, width, height, angle: 0, groupIds: [], ...more });
const words = (text, x, y, fontSize = 20, more = {}) => ({ id: `t${n += 1}`, type: "text", text, x, y, width: text.length * fontSize * 0.55, height: fontSize * 1.25, fontSize, angle: 0, groupIds: [], ...more });
const arrow = (x, y, dx, dy) => ({ id: `a${n += 1}`, type: "arrow", x, y, width: Math.abs(dx), height: Math.abs(dy), points: [[0, 0], [dx, dy]], angle: 0, groupIds: [] });
const topic = (name, x, y) => [words(name, x, y, 40), ...[0, 1, 2].flatMap((row) => [box(x, y + 90 + row * 170), words(`Box ${row}`, x + 40, y + 115 + row * 170), box(x + 430, y + 90 + row * 170), words(`Side ${row}`, x + 470, y + 115 + row * 170), arrow(x + 198, y + 128 + row * 170, 224, 0)])];
const NAMES = ["Clients", "Sign in", "Catalog", "Orders", "Payments", "Delivery"];
const shop = () => [...NAMES.flatMap((name, i) => topic(name, (i % 3) * 900, Math.floor(i / 3) * 720)), arrow(640, 299, 250, 0), arrow(315, 530, 0, 175)];
const cutsThrough = (cuts, e) => cuts.filter((c) => c.x < e.x + e.width && e.x < c.x + c.w && c.y < e.y + e.height && e.y < c.y + c.h).length;

test("a big drawing is divided between its groups, in reading order, and no box is cut", () => {
  const drawing = shop();
  assert.equal(isBigCanvas(drawing), true);
  const cuts = autoCuts(drawing);
  assert.deepEqual(cutNames(cuts, drawing), NAMES);
  for (const e of drawing.filter((one) => one.type === "rectangle")) assert.equal(cutsThrough(cuts, e), 1);
  assert.equal(outsideCuts(cuts, drawing), 0);
});

test("a small drawing stays one picture, an empty one gives nothing", () => {
  const small = topic("Hello", 0, 0);
  assert.equal(isBigCanvas(small), false);
  assert.equal(autoCuts(small).length, 1);
  assert.equal(isBigCanvas([]), false);
  assert.deepEqual(autoCuts([{ ...box(0, 0), isDeleted: true }]), []);
});

test("asking for more or fewer pictures gives that many, and a single box is never divided", () => {
  const drawing = shop();
  for (const count of [1, 2, 3, 5, 8, 12]) assert.equal(autoCuts(drawing, { count }).length, count);
  assert.equal(autoCuts([box(0, 0, 5000, 4000)], { count: 4 }).length, 1);
  assert.equal(autoCuts([box(0, 0, 5000, 4000)]).length, 1);
});

test("groups and frames stay in one piece; the words of an arrow do not count as a thing", () => {
  const grouped = [box(0, 0, 190, 76, { groupIds: ["g"] }), box(2000, 0, 190, 76, { groupIds: ["g"] }), box(4000, 0)];
  const cuts = autoCuts(grouped, { count: 2 });
  assert.ok(cuts[0].x + cuts[0].w > 2190);
  const frame = { id: "f", type: "frame", name: " Login \n flow ", x: 3000, y: 0, width: 800, height: 600, angle: 0, groupIds: [] };
  const framed = [box(0, 0), frame, box(3010, 10, 90, 40, { frameId: "f" }), box(3700, 500, 400, 40, { frameId: "f" })];
  assert.deepEqual(cutNames(autoCuts(framed), framed), ["Part 1", "Login flow"]);
  const line = arrow(0, 0, 3000, 0);
  assert.equal(autoCuts([line, words("calls", 1500, 0, 20, { containerId: line.id })]).length, 1);
});

test("a crowded canvas without gaps is still divided, with every box in a picture", () => {
  const crowded = Array.from({ length: 200 }, (_, i) => box((i % 20) * 200 + (Math.floor(i / 20) % 2) * 100, Math.floor(i / 20) * 78, 210, 80));
  const cuts = autoCuts(crowded);
  assert.ok(cuts.length > 2);
  assert.equal(outsideCuts(cuts, crowded), 0);
});

test("something drawn later, away from the rectangles, is counted", () => {
  const drawing = shop();
  const cuts = autoCuts(drawing);
  assert.equal(outsideCuts(cuts, [...drawing, box(9000, 9000), words("new", 9500, 9000)]), 2);
  const area = mapArea(cuts, [...drawing, box(9000, 9000)]);
  assert.ok(area.x + area.w >= 9190 && area.y <= 0);
});

test("rectangles can be moved, resized and put in another order", () => {
  const cut = { id: "a", x: 0, y: 0, w: 300, h: 200 };
  assert.deepEqual(dragCut(cut, "", 5, -5), { id: "a", x: 5, y: -5, w: 300, h: 200 });
  assert.deepEqual(dragCut(cut, "nw", 50, 20), { id: "a", x: 50, y: 20, w: 250, h: 180 });
  assert.deepEqual(dragCut(cut, "e", -900, 0).w, MIN_CUT);
  assert.deepEqual(dragCut(cut, "w", 900, 0), { id: "a", x: 300 - MIN_CUT, y: 0, w: MIN_CUT, h: 200 });
  assert.deepEqual(moveCut(["a", "b", "c", "d"], 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moveCut(["a", "b", "c", "d"], 0, 9), ["b", "c", "d", "a"]);
});

test("a rectangle pulled over others takes them in, the numbers close up, and they return when it is pulled back", () => {
  const drawing = [0, 200, 400, 600].map((y) => box(0, y, 190, 76));
  const cuts = [0, 200, 400, 600].map((y, i) => ({ id: `c${i + 1}`, x: -30, y: y - 50, w: 250, h: 150 }));
  const ids = (list) => settleCuts(list, drawing).map((c) => c.id);
  assert.deepEqual(settleCuts(cuts, drawing), cuts);
  const wide = touchCut(cuts, { ...cuts[0], h: 540 }); // over 2, and over the box of 3 but not all of its rectangle
  assert.deepEqual(ids(wide), ["c1", "c4"]);
  assert.deepEqual(cutNames(settleCuts(wide, drawing), drawing), ["Part 1", "Part 2"]);
  assert.equal(outsideCuts(settleCuts(wide, drawing), drawing), 0);
  assert.deepEqual(ids(touchCut(wide, cuts[0])), ["c1", "c2", "c3", "c4"]);
  // Another order of what is seen keeps the covered ones behind the one they came after.
  assert.deepEqual(orderCuts(wide, [wide[3], wide[0]]).map((c) => c.id), ["c4", "c1", "c2", "c3"]);
});

test("a rectangle covered in part keeps what is still its own, beside the other", () => {
  const drawing = [box(0, 0), box(0, 200), box(0, 400)];
  const cuts = [{ id: "a", x: -30, y: -50, w: 250, h: 150 }, { id: "b", x: -30, y: 150, w: 250, h: 350 }];
  const [a, b] = settleCuts(touchCut(cuts, { ...cuts[0], h: 360 }), drawing);
  assert.deepEqual([a.h, b.y, b.h], [360, 310, 190]);
  // A box only half covered stays whole in its own picture.
  assert.equal(settleCuts(touchCut(cuts, { ...cuts[0], h: 280 }), drawing)[1].y, 150);
});

test("the rectangles a person set are there at the next save, damaged ones are left out", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  try {
    assert.equal(loadCuts("local:1"), null);
    saveCuts("local:1", { small: true, cuts: [{ id: "x", x: 1.4, y: 2, w: 100, h: 90 }, { id: "y", x: NaN, y: 0, w: 5, h: 5 }] });
    saveCuts("local:2", { small: false });
    assert.deepEqual(loadCuts("local:1"), { small: true, cuts: [{ id: "kept-1", x: 1, y: 2, w: 100, h: 90 }] });
    assert.deepEqual(loadCuts("local:2"), { small: false, cuts: null });
    store.set("sketchizi.notion.cuts", "{broken");
    assert.equal(loadCuts("local:1"), null);
  } finally { delete globalThis.localStorage; }
});

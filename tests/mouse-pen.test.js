import test from "node:test";
import assert from "node:assert/strict";
import { getFreedrawOutlinePoints } from "@excalidraw/element";
import { appendFreeDrawPreviewSample, createFreeDrawElementFromSamples } from "../src/features/canvas/freeDrawEngine.js";
import { createSteadySmoother, getSteadiness, setSteadiness, steadySamples } from "../src/features/canvas/mousePen.js";

const appState = {
  zoom: { value: 2 }, scrollX: 40, scrollY: -15, offsetLeft: 0, offsetTop: 0,
  currentItemStrokeWidth: 2, currentItemStrokeVariability: "variable", currentItemStrokeColor: "#1e1e1e", currentItemOpacity: 100,
};
const sample = (x, y, i) => ({ clientX: x, clientY: y, pressure: 0.5, timeStamp: i * 8, pointerType: "mouse" });
/** A slow straight line drawn by a shaky hand on a mouse that reports whole pixels. */
const shaky = Array.from({ length: 240 }, (_, i) => sample(Math.round(100 + i * 2), Math.round(300 + 3 * Math.sin(i / 2)), i));

test("the shake is gone, and the line starts and ends where the hand did", () => {
  const steady = steadySamples(shaky);
  const first = steady[0], last = steady.at(-1);
  assert.deepEqual([first.clientX, first.clientY], [shaky[0].clientX, shaky[0].clientY]);
  assert.deepEqual([last.clientX, last.clientY], [shaky.at(-1).clientX, shaky.at(-1).clientY]);
  const inner = steady.filter((point) => point.clientX > 140 && point.clientX < 540).map((point) => point.clientY);
  assert.ok(Math.max(...inner) - Math.min(...inner) < 1.2, "6px of shake becomes about 1");
});

test("a curve keeps its size", () => {
  const circle = steadySamples(Array.from({ length: 200 }, (_, i) => sample(400 + 60 * Math.cos(i / 25), 400 + 60 * Math.sin(i / 25), i)));
  for (const point of circle.slice(10, -10)) assert.ok(Math.abs(Math.hypot(point.clientX - 400, point.clientY - 400) - 60) < 1.5);
});

test("adding points one by one gives the same line as all at once, and only the end still moves", () => {
  const growing = createSteadySmoother();
  let before = [];
  shaky.forEach((point, i) => {
    growing.push({ x: point.clientX, y: point.clientY, pressure: point.pressure });
    assert.deepEqual(growing.points.map(({ x, y }) => [x, y]), steadySamples(shaky.slice(0, i + 1)).map((p) => [p.clientX, p.clientY]));
    const kept = before.slice(0, -13);
    assert.deepEqual(growing.points.slice(0, kept.length), kept);
    before = growing.points.map((p) => ({ ...p }));
  });
});

test("a click, and a hand that does not move, still make a stroke", () => {
  for (const samples of [[sample(5, 5, 0)], [sample(5, 5, 0), sample(5, 5, 1), sample(5, 5, 2)]]) {
    const element = createFreeDrawElementFromSamples(samples, appState, { steady: true });
    assert.ok(element.points.length >= 2);
    assert.ok(element.points.flat().every(Number.isFinite));
  }
});

test("what is seen while drawing is what is kept", () => {
  const session = { pointerType: "mouse", simulatePressure: true, steady: true, previewPoints: [] };
  for (const point of shaky) appendFreeDrawPreviewSample(session, point, { left: 0, top: 0 });
  const seen = session.previewSmoother.points.map((p) => [p.x, p.y]);
  const same = (a, b) => { assert.equal(a.length, b.length); a.forEach(([x, y], i) => assert.ok(Math.hypot(x - b[i][0], y - b[i][1]) < 1e-6)); };
  const zoomed = createFreeDrawElementFromSamples(shaky, appState, { steady: true });
  same(seen, zoomed.points.map(([x, y]) => [(x + zoomed.x + 40) * 2, (y + zoomed.y - 15) * 2]));
  // The outline too; at 100%, because Excalidraw's outline itself differs a little between zooms, for every pen.
  const plain = createFreeDrawElementFromSamples(shaky, { ...appState, zoom: { value: 1 }, scrollX: 0, scrollY: 0 }, { steady: true });
  same(getFreedrawOutlinePoints({ ...plain, points: seen }), getFreedrawOutlinePoints(plain).map(([x, y]) => [x + plain.x, y + plain.y]));
});

test("the user's strength decides how much shake is left, in both the preview and the kept line", () => {
  const shake = (strength) => {
    const inner = steadySamples(shaky, strength).filter((point) => point.clientX > 240 && point.clientX < 440).map((point) => point.clientY);
    return Math.max(...inner) - Math.min(...inner);
  };
  assert.ok(shake(0) > shake(20) && shake(20) > shake(50) && shake(50) >= shake(100));
  assert.deepEqual(steadySamples(shaky), steadySamples(shaky, 50));
  for (const steadiness of [0, 100]) {
    const session = { pointerType: "mouse", simulatePressure: true, steady: true, steadiness, previewPoints: [] };
    for (const point of shaky) appendFreeDrawPreviewSample(session, point, { left: 0, top: 0 });
    const kept = createFreeDrawElementFromSamples(shaky, { ...appState, zoom: { value: 1 }, scrollX: 0, scrollY: 0 }, { steady: true, steadiness });
    session.previewSmoother.points.forEach((point, i) => assert.ok(Math.hypot(point.x - kept.points[i][0] - kept.x, point.y - kept.points[i][1] - kept.y) < 1e-6));
  }
});

test("a strength is kept between 0 and 100", () => {
  assert.equal(getSteadiness(), 50);
  for (const [given, kept] of [[140, 100], [-5, 0], [62.4, 62]]) { setSteadiness(given); assert.equal(getSteadiness(), kept); }
  setSteadiness(50);
});

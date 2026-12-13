import test from "node:test";
import assert from "node:assert/strict";
import { calculateEqualSpacingGuides, getElementBounds } from "../src/features/canvas/alignmentGuides.js";

// The original exhaustive (quadratic) search, kept here as the reference the optimised version must match
// exactly: same guides, same values, same order.
function referenceEqualSpacing(elements, selectedIds, tolerance) {
  const visible = (el) => el && !el.isDeleted && !el.deleted && Number.isFinite(Number(el.x)) && Number.isFinite(Number(el.y));
  if (!Array.isArray(elements) || !(selectedIds instanceof Set) || selectedIds.size !== 1) return [];
  const movingElement = elements.find((el) => visible(el) && selectedIds.has(el.id));
  if (!movingElement) return [];
  const moving = getElementBounds(movingElement);
  const stationary = elements.filter((el) => visible(el) && !selectedIds.has(el.id))
    .map((element) => ({ element, bounds: getElementBounds(element) }));
  const overlaps = (aStart, aEnd, bStart, bEnd) => Math.min(aEnd, bEnd) >= Math.max(aStart, bStart);
  const guides = [];
  for (const axis of ["x", "y"]) {
    const start = axis === "x" ? moving.left : moving.top;
    const end = axis === "x" ? moving.right : moving.bottom;
    const crossStart = axis === "x" ? moving.top : moving.left;
    const crossEnd = axis === "x" ? moving.bottom : moving.right;
    const candidates = stationary.filter(({ bounds }) => overlaps(
      crossStart, crossEnd, axis === "x" ? bounds.top : bounds.left, axis === "x" ? bounds.bottom : bounds.right));
    for (const before of candidates) for (const after of candidates) {
      if (before === after) continue;
      const beforeEnd = axis === "x" ? before.bounds.right : before.bounds.bottom;
      const afterStart = axis === "x" ? after.bounds.left : after.bounds.top;
      if (beforeEnd > start || afterStart < end) continue;
      const gapBefore = start - beforeEnd;
      const gapAfter = afterStart - end;
      const delta = (gapAfter - gapBefore) / 2;
      if (Math.abs(delta) > tolerance) continue;
      guides.push({
        axis, kind: "spacing", delta, distance: Math.abs(delta),
        position: axis === "x" ? moving.centerY : moving.centerX,
        start: beforeEnd, end: afterStart, gap: (gapBefore + gapAfter) / 2,
      });
    }
  }
  return guides.sort((a, b) => a.distance - b.distance).slice(0, 2);
}

// Small deterministic PRNG so a failure is reproducible.
function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildScene(random, { count, grid, fractional }) {
  const pick = (max) => {
    const raw = random() * max;
    if (grid) return Math.round(raw / grid) * grid;
    return fractional ? raw : Math.round(raw);
  };
  const elements = [];
  for (let index = 0; index < count; index += 1) {
    const zeroSize = random() < 0.05;
    elements.push({
      id: `e${index}`,
      type: "rectangle",
      x: pick(600),
      y: pick(600),
      width: zeroSize ? 0 : Math.max(1, pick(120)),
      height: zeroSize ? 0 : Math.max(1, pick(120)),
      isDeleted: random() < 0.05,
    });
  }
  return elements;
}

test("optimised equal-spacing search matches the exhaustive search exactly", () => {
  const random = rng(20240607);
  let trials = 0;
  let nonEmpty = 0;
  for (const count of [0, 1, 2, 3, 6, 15, 40, 120]) {
    for (const grid of [0, 10, 25]) {
      for (const fractional of [false, true]) {
        for (const tolerance of [0, 3, 7, 9]) {
          for (let repeat = 0; repeat < 12; repeat += 1) {
            const elements = buildScene(random, { count, grid, fractional });
            if (!elements.length) {
              assert.deepEqual(calculateEqualSpacingGuides(elements, new Set(["e0"]), tolerance), []);
              continue;
            }
            const movingId = elements[Math.floor(random() * elements.length)].id;
            const selected = new Set([movingId]);
            const expected = referenceEqualSpacing(elements, selected, tolerance);
            const actual = calculateEqualSpacingGuides(elements, selected, tolerance);
            assert.deepEqual(actual, expected, `count=${count} grid=${grid} fractional=${fractional} tol=${tolerance} repeat=${repeat}`);
            trials += 1;
            if (expected.length) nonEmpty += 1;
          }
        }
      }
    }
  }
  assert.ok(trials > 1500, `ran ${trials} trials`);
  assert.ok(nonEmpty > 100, `only ${nonEmpty} trials produced guides, the comparison would be too weak`);
});

test("equal-spacing search ignores multi-selection and unknown ids like before", () => {
  const elements = [
    { id: "a", type: "rectangle", x: 0, y: 0, width: 10, height: 10 },
    { id: "b", type: "rectangle", x: 40, y: 0, width: 10, height: 10 },
    { id: "c", type: "rectangle", x: 100, y: 0, width: 10, height: 10 },
  ];
  assert.deepEqual(calculateEqualSpacingGuides(elements, new Set(["a", "b"]), 7), []);
  assert.deepEqual(calculateEqualSpacingGuides(elements, new Set(["missing"]), 7), []);
  // b sits between a and c with gaps 30 and 50: not within a 7px tolerance, so no guide.
  assert.deepEqual(calculateEqualSpacingGuides(elements, new Set(["b"]), 7), referenceEqualSpacing(elements, new Set(["b"]), 7));
});

test("equal-spacing search is much cheaper than the exhaustive search on a dense scene", () => {
  const random = rng(7);
  // A tall column of stacked text blocks: nearly everything overlaps on the cross axis, the worst case for pair testing.
  const elements = Array.from({ length: 2500 }, (_, index) => ({
    id: `t${index}`, type: "text", x: Math.round(random() * 900), y: Math.round(random() * 12000), width: 200 + Math.round(random() * 300), height: 24,
  }));
  const selected = new Set([elements[1250].id]);
  const time = (fn, iterations) => {
    const start = performance.now();
    for (let i = 0; i < iterations; i += 1) fn(elements, selected, 9);
    return (performance.now() - start) / iterations;
  };
  const reference = (list, ids, tolerance) => referenceEqualSpacing(list, ids, tolerance);
  time(calculateEqualSpacingGuides, 3); time(reference, 1); // warm up
  const optimised = time(calculateEqualSpacingGuides, 20);
  const exhaustive = time(reference, 3);
  assert.ok(optimised * 3 < exhaustive, `expected at least 3x faster, got ${optimised.toFixed(2)}ms vs ${exhaustive.toFixed(2)}ms`);
});

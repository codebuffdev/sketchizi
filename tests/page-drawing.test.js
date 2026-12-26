import test from "node:test";
import assert from "node:assert/strict";
import { SPOT_SIZE, drawingsAsImages, elementsOnSpot, freeSpot, parseSpot, spotAddress, spotCenter, spotsInText } from "../src/features/page-drawing/drawingSpots.js";

const at = (spot, id, extra = {}) => ({ id, ...spotCenter(spot), width: 50, height: 50, ...extra });

test("an address names a spot; the middle of the canvas and anything out of reach is none", () => {
  assert.deepEqual(parseSpot("drawing:-3_12"), { column: -3, row: 12 });
  assert.equal(spotAddress({ column: -3, row: 12 }), "drawing:-3_12");
  for (const address of ["drawing:0_0", "drawing:25_1", "sketchizi://tab/a", "static", "", null]) assert.equal(parseSpot(address), null);
});

test("a drawing is what stands on its spot, also a line that runs to the left; deleted shapes do not count", () => {
  const a = { column: 2, row: 1 }, b = { column: 4, row: 1 };
  const far = { id: "line", x: b.column * SPOT_SIZE - SPOT_SIZE * 0.4, y: SPOT_SIZE, width: 9000, height: 0, points: [[0, 0], [9000, 0]] };
  const left = { id: "left", x: a.column * SPOT_SIZE + 300, y: SPOT_SIZE, width: 600, height: 0, points: [[0, 0], [-600, 0]] };
  const list = [at(a, "one"), at(a, "gone", { isDeleted: true }), at(b, "two"), far, left, { id: "old", x: 10, y: 10, width: 5, height: 5 }];
  assert.deepEqual(elementsOnSpot(list, a).map(({ id }) => id), ["one", "left"]);
  assert.deepEqual(elementsOnSpot(list, b).map(({ id }) => id), ["two", "line"]);
  assert.deepEqual(elementsOnSpot(list, null), []);
});

test("a new drawing never lands on or beside another one, not even one that was deleted or is only named in the text", () => {
  const used = [{ column: 0, row: 0 }, { column: 5, row: 5 }, { column: -7, row: 2 }, { column: 9, row: -9 }];
  const elements = [at(used[1], "x"), at(used[2], "y", { isDeleted: true })];
  const text = "Hi\n\n```sketchizi-diagram\ndrawing:9_-9\n```\n";
  assert.deepEqual(spotsInText(text), [used[3]]);
  for (let round = 0; round < 500; round += 1) {
    const spot = freeSpot(elements, text);
    assert.ok(parseSpot(spotAddress(spot)));
    for (const other of used) assert.ok(Math.max(Math.abs(other.column - spot.column), Math.abs(other.row - spot.row)) >= 2);
  }
  assert.equal(freeSpot(elements, text, () => 0.5), null); // always the middle: nothing free was found
});

test("outside the page drawings are ordinary pictures, and nothing else in the text changes", () => {
  const text = "A\n\n```sketchizi-diagram\ndrawing:3_4\ncaption: Plan [A]\n```\n\n```js\ndrawing:3_4\n```\n\n```sketchizi-diagram\ndrawing:5_5\n```\n\n```sketchizi-diagram\nsketchizi://tab/x\n```\nB";
  assert.equal(drawingsAsImages(text, new Map([["drawing:3_4", "data:image/png;base64,AA"], ["drawing:5_5", ""]])),
    "A\n\n![Plan \\[A\\]](data:image/png;base64,AA)\n\n```js\ndrawing:3_4\n```\n\n\n\n```sketchizi-diagram\nsketchizi://tab/x\n```\nB");
});

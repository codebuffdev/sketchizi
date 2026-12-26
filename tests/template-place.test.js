import assert from "node:assert/strict";
import test from "node:test";
import { middleOfView, offsetForTemplate, selectionOf } from "../src/features/design/templates/templatePlace.js";

const template = [80, 30, 1080, 530]; // 1000 × 500
const placed = (drawn, center) => { const [dx, dy] = offsetForTemplate(template, drawn, center); return [template[0] + dx, template[1] + dy, template[2] + dx, template[3] + dy]; };
const hits = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

test("a template goes to the middle of what is looked at when that is free", () => {
  assert.deepEqual(placed([], { x: 0, y: 0 }), [-500, -250, 500, 250]);
  assert.deepEqual(placed([[0, 0, 200, 100]], { x: 3000, y: 0 }), [2500, -250, 3500, 250]);
  // Free, though the drawing reaches around it.
  assert.deepEqual(placed([[-2000, 0, -1900, 100], [1900, 0, 2000, 100]], { x: 0, y: 0 }), [-500, -250, 500, 250]);
});

test("otherwise it goes beside or under the drawing, and never on it", () => {
  assert.deepEqual(placed([[0, 0, 200, 100]], { x: 100, y: 50 }).slice(0, 2), [0, 220], "under something small");
  assert.deepEqual(placed([[0, 0, 300, 900]], { x: 100, y: 50 }).slice(0, 2), [420, 0], "beside something high");
  const drawn = [];
  for (let count = 0; count < 9; count += 1) {
    const box = placed(drawn, { x: 500, y: 250 });
    assert.ok(!drawn.some((other) => hits(box, other)), `template ${count + 1}`);
    drawn.push(box);
  }
  const [width, height] = [Math.max(...drawn.map((b) => b[2])) - Math.min(...drawn.map((b) => b[0])), Math.max(...drawn.map((b) => b[3])) - Math.min(...drawn.map((b) => b[1]))];
  assert.ok(width / height < 4 && height / width < 4, `many templates stay together, not in one long row: ${width} × ${height}`);
});

test("the middle of the view, and a selection of everything that was added", () => {
  assert.deepEqual(middleOfView({ scrollX: -100, scrollY: 50, width: 1000, height: 600, zoom: { value: 0.5 } }), { x: 1100, y: 550 });
  assert.deepEqual(selectionOf([{ id: "a", groupIds: ["in", "out"] }, { id: "b", containerId: "a", groupIds: [] }]), { selectedElementIds: { a: true }, selectedGroupIds: { out: true } });
});

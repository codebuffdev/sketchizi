import test from "node:test";
import assert from "node:assert/strict";
import { EDGE_PX, edgeSpeed } from "../src/features/canvas/edgePan.js";
import { canvasTexts, findTexts } from "../src/features/canvas/canvasText.js";
import { layoutGap } from "../src/utils/alignElements.js";
import { isFindShortcut } from "../src/features/commands/platformShortcut.js";

test("the view moves only near an edge, faster further out, and no faster beyond it", () => {
  assert.equal(edgeSpeed(500, 0, 1000), 0);
  assert.equal(edgeSpeed(EDGE_PX, 0, 1000), 0);
  assert.ok(edgeSpeed(20, 0, 1000) < 0 && edgeSpeed(980, 0, 1000) > 0);
  assert.ok(edgeSpeed(995, 0, 1000) > edgeSpeed(970, 0, 1000));
  assert.equal(edgeSpeed(1000, 0, 1000), edgeSpeed(1400, 0, 1000));
});

const box = (id, x, extra = {}) => ({ id, type: "rectangle", x, y: 0, width: 100, height: 50, ...extra });
const text = (id, words, extra = {}) => ({ id, type: "text", x: 0, y: 0, width: 80, height: 25, text: words, originalText: words, ...extra });
const arrow = (from, to) => ({ id: "arrow", type: "arrow", x: 0, y: 0, width: 50, height: 0, points: [[0, 0], [50, 0]], startBinding: { elementId: from }, endBinding: { elementId: to } });

test("arranged boxes get more room when an arrow joins two of them, and room for its words", () => {
  const boxes = [box("a", 0), box("b", 300), box("c", 600)];
  assert.equal(layoutGap(boxes, ["a", "b", "c"], "horizontal"), 24);
  assert.equal(layoutGap([...boxes, arrow("a", "b")], ["a", "b", "c"], "horizontal"), 96);
  assert.equal(layoutGap([...boxes, arrow("a", "b")], ["b", "c"], "horizontal"), 24);
  const named = [...boxes, arrow("a", "b"), text("words", "reads and writes", { containerId: "arrow", width: 140 })];
  assert.equal(layoutGap(named, ["a", "b", "c"], "horizontal"), 204);
  assert.equal(layoutGap(named, ["a", "b", "c"], "vertical"), 96);
});

test("the search finds what is written in boxes, arrows, frames and notes", () => {
  const rows = canvasTexts([
    box("a", 0), text("t1", "Orders API", { containerId: "a" }), text("t2", "Call the api twice", { y: 300 }),
    text("gone", "API", { isDeleted: true }), { id: "f", type: "frame", x: 0, y: 500, width: 9, height: 9, name: "Billing" },
    { id: "n", type: "image", x: 0, y: 600, width: 9, height: 9, customData: { sketchiziNote: { title: "Ask about apis", text: "before Friday" } } },
  ]);
  assert.deepEqual(rows.map(({ kind, target }) => [kind, target.id]), [["Box", "a"], ["Text", "t2"], ["Frame", "f"], ["Note", "n"]]);
  assert.deepEqual(findTexts(rows, "API").best.map(({ id }) => id), ["t1", "t2", "n"]);
  assert.equal(findTexts(rows, "call").best[0].id, "t2");
  assert.deepEqual(findTexts(rows, "zebra"), { best: [], more: 0 });
  assert.deepEqual([findTexts(rows, "", 2).best.length, findTexts(rows, "", 2).more], [2, 2]);
});

test("Ctrl+F and Cmd+F search; with Shift or Alt they are something else", () => {
  assert.ok(isFindShortcut({ key: "f", ctrlKey: true }) && isFindShortcut({ key: "F", metaKey: true }));
  assert.ok(!isFindShortcut({ key: "f" }) && !isFindShortcut({ key: "f", ctrlKey: true, shiftKey: true }) && !isFindShortcut({ key: "f", ctrlKey: true, altKey: true }));
});

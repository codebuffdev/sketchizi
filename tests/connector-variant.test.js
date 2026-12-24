import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyConnectorVariant, selectedConnectors } from "../src/features/canvas/connectorVariant.js";
import { applyLineGeometryStyle } from "../src/features/canvas/lineGeometryStyle.js";
import { findChild, variantChildIdForElement } from "../src/components/app/primaryDockModel.js";

const connector = (over = {}) => ({
  id: "a", type: "arrow", x: 10, y: 20, width: 200, height: 80, angle: 0, points: [[0, 0], [200, 80]], roundness: null, elbowed: false,
  strokeColor: "#e05252", strokeWidth: 4, strokeStyle: "solid", startArrowhead: null, endArrowhead: "arrow",
  startBinding: { elementId: "r" }, version: 3, ...over,
});
const to = (element, id) => applyConnectorVariant(element, findChild(id).record.patch);
const ARROWS = ["arrow", "double-arrow", "curved-arrow", "elbow-arrow", "dashed-arrow"];
const LINES = ["line", "dashed-line", "dotted-line", "smart-line"];

test("every arrow and line type can be turned into every other one, and the dock then names it so", () => {
  for (const [type, ids] of [["arrow", ARROWS], ["line", LINES]]) {
    for (const from of ids) for (const next of ids) {
      const start = to(connector(type === "line" ? { type, endArrowhead: null } : {}), from);
      const out = to(start, next);
      assert.equal(variantChildIdForElement(out), next, `${from} -> ${next}`);
      const last = out.points.at(-1);
      assert.deepEqual([out.x + last[0], out.y + last[1]], [210, 100], `${from} -> ${next} keeps its end`);
      assert.equal(out.strokeColor, "#e05252");
      assert.equal(out.strokeWidth, 4);
      assert.deepEqual(out.startBinding, { elementId: "r" });
      assert.ok(out.version > start.version);
    }
  }
});

test("back to straight removes the corners of an elbow and the bend of a curve, never points the user placed", () => {
  for (const id of ["curved-arrow", "elbow-arrow"]) assert.equal(to(to(connector(), id), "arrow").points.length, 2, id);
  const bent = connector({ points: [[0, 0], [60, 90], [200, 80]] });
  assert.equal(to(bent, "double-arrow").points.length, 3);
  assert.equal(applyLineGeometryStyle(applyLineGeometryStyle(connector(), "rounded-elbow"), "straight").points.length, 2);
});

test("only a selection of nothing but unlocked arrows, or nothing but unlocked lines, is changed", () => {
  const pick = (...elements) => selectedConnectors(elements, { selectedElementIds: Object.fromEntries(elements.map((e) => [e.id, true])) });
  assert.deepEqual(pick(connector(), connector({ id: "b" })), { type: "arrow", ids: ["a", "b"] });
  assert.equal(pick(connector(), { id: "r", type: "rectangle" }), null);
  assert.equal(pick(connector(), connector({ id: "b", type: "line" })), null);
  assert.equal(pick(connector({ locked: true })), null);
  assert.equal(pick(connector({ type: "line", polygon: true })), null);
  assert.equal(pick(), null);
});

test("the dock changes the selected arrow before it arms a tool, also when the button press emptied the selection", () => {
  const dock = readFileSync(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
  assert.match(dock, /if \(!retypeSelection\(child\)\) runChild\(child\);/);
  assert.match(dock, /const connectors = liveConnectors\(\);\s*runChild\(child\);\s*setRetype\(/);
});

test("an elbow arrow between two shapes enters them head-on", () => {
  const corners = (start, end) => {
    const out = to(connector({ startBinding: { elementId: "r", fixedPoint: start }, endBinding: { elementId: "s", fixedPoint: end } }), "elbow-arrow");
    return out.points.map(([x, y]) => [x + out.x, y + out.y]);
  };
  assert.deepEqual(corners([1.02, 0.5], [-0.02, 0.5]), [[10, 20], [110, 20], [110, 100], [210, 100]], "right side to left side");
  assert.deepEqual(corners([0.5, 1], [0.5, 0]), [[10, 20], [10, 60], [210, 60], [210, 100]], "bottom to top");
  assert.deepEqual(corners([1, 0.5], [0.5, 0]), [[10, 20], [210, 20], [210, 100]], "right side to top");
  assert.deepEqual(corners([0.5, 1], [0, 0.5]), [[10, 20], [10, 100], [210, 100]], "bottom to left side");
  assert.equal(corners([0, 0.5], [1, 0.5]).length, 3, "pointing away: the plain elbow");
});

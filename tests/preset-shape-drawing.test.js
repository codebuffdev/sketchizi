import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PRESET_KINDS, PRESET_SHAPE_TYPE, buildPresetSkeleton, cylinderCapRadius, dockToolIdOf, presetDragBox, presetKindOfTool, presetToolId,
  rigidShapeKind, styleElementType, styleToolTypeOf,
} from "../src/features/canvas/presetShapes.js";
import { ALL_CHILDREN, armedIdOfChild, defaultSlotMemory, resolveActiveChild, variantChildIdForElement } from "../src/components/app/primaryDockModel.js";
import { normalizeToolKey } from "../src/features/canvas/toolStylePresets.js";
import { isStyleCapableContext } from "../src/components/app/dockViewModel.js";
import { getElementMeasurement } from "../src/features/canvas/elementMeasurement.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const armed = (kind) => ({ type: "custom", customType: presetToolId(kind) });

test("choosing a preset shape arms a drawing tool; nothing is inserted until the drag", () => {
  const dock = read("../src/components/app/PrimaryDock.jsx");
  assert.doesNotMatch(dock, /insertPresetShape/);
  assert.match(dock, /setActiveTool\?\.\(\{ type: "custom", customType \}\)/);
  for (const kind of PRESET_KINDS) {
    assert.equal(presetKindOfTool(armed(kind)), kind);
    const child = ALL_CHILDREN.find((item) => item.preset === kind);
    assert.equal(armedIdOfChild(child), dockToolIdOf(armed(kind)));
    assert.equal(resolveActiveChild({ activeToolType: dockToolIdOf(armed(kind)), slotMemory: defaultSlotMemory() }).id, child.id);
  }
  assert.equal(presetKindOfTool({ type: "rectangle" }), null);
  assert.equal(presetKindOfTool({ type: "custom", customType: "other" }), null);
});

test("an armed outline shape uses the Rectangle look and options; a sticky note keeps its own", () => {
  assert.equal(styleToolTypeOf(armed("triangle")), PRESET_SHAPE_TYPE);
  assert.equal(normalizeToolKey(PRESET_SHAPE_TYPE), "rectangle");
  assert.equal(normalizeToolKey(styleToolTypeOf(armed("sticky-note"))), null);
  assert.ok(isStyleCapableContext({ activeTool: presetToolId("hexagon") }));
  assert.ok(!isStyleCapableContext({ activeTool: presetToolId("sticky-note") }));
  assert.ok(!isStyleCapableContext({ activeTool: "selection" }));
});

test("the drag box follows the pointer in every direction, with Shift and Alt", () => {
  assert.deepEqual(presetDragBox({ x: 10, y: 10 }, { x: 110, y: 60 }), { x: 10, y: 10, width: 100, height: 50 });
  assert.deepEqual(presetDragBox({ x: 110, y: 60 }, { x: 10, y: 10 }), { x: 10, y: 10, width: 100, height: 50 });
  assert.deepEqual(presetDragBox({ x: 0, y: 0 }, { x: -100, y: 40 }, { square: true }), { x: -100, y: 0, width: 100, height: 100 });
  assert.deepEqual(presetDragBox({ x: 50, y: 50 }, { x: 80, y: 70 }, { fromCenter: true }), { x: 20, y: 30, width: 60, height: 40 });
});

test("every preset fills exactly the dragged box", () => {
  for (const kind of PRESET_KINDS) {
    const parts = buildPresetSkeleton(kind, { cx: 100, cy: 50, width: 60, height: 12 });
    const xs = parts.flatMap((part) => (part.points ? part.points.map(([x]) => part.x + x) : [part.x, part.x + part.width]));
    const ys = parts.flatMap((part) => (part.points ? part.points.map(([, y]) => part.y + y) : [part.y, part.y + part.height]));
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [70, 130, 44, 56], kind);
  }
  assert.equal(cylinderCapRadius(12), 6);
});

test("finished shapes are recognised by their marker, and older ones by their outline at any size or flip", () => {
  const line = (points, extra = {}) => ({ type: "line", points, ...extra });
  for (const kind of ["triangle", "hexagon", "funnel"]) {
    const [shape] = buildPresetSkeleton(kind);
    assert.equal(rigidShapeKind(shape), kind);
    const flipped = shape.points.map(([x, y]) => [x * -2.5, y * 0.4]);
    assert.equal(rigidShapeKind(line(flipped)), kind, `${kind} without marker`);
  }
  const body = buildPresetSkeleton("cylinder")[1];
  assert.equal(rigidShapeKind(body), "cylinder-body");
  assert.equal(rigidShapeKind(line([[0, 0], [50, 0], [100, 0]])), null);
  assert.equal(rigidShapeKind(line([[0, 0], [30, -100], [100, 0], [0, 0]])), null, "a hand-drawn triangle stays bendable");
  assert.equal(rigidShapeKind({ type: "arrow", points: [[0, 0], [50, -100], [100, 0], [0, 0]] }), null);
});

test("a finished shape is treated as a shape: icon, options and size label", () => {
  const [shape] = buildPresetSkeleton("triangle");
  assert.equal(variantChildIdForElement(shape), "triangle");
  assert.equal(resolveActiveChild({ activeToolType: "selection", selectedType: "line", selectedVariantId: "triangle", slotMemory: defaultSlotMemory() }).id, "triangle");
  assert.equal(styleElementType(shape), PRESET_SHAPE_TYPE);
  assert.equal(styleElementType({ type: "line", points: [[0, 0], [9, 9]] }), "line");
  assert.equal(getElementMeasurement({ ...shape, width: 160, height: 140 }).label, "160 × 140 px");
});

test("bend handles and the line editor are off for finished shapes", () => {
  assert.match(read("../src/components/app/ArrowVertexEditor.jsx"), /const editable = element && !rigid && LINEAR_TYPES/);
  const canvas = read("../src/components/app/SketchiziCanvas.jsx");
  assert.match(canvas, /attachRigidShapeGuard\(root, api\)/);
  assert.match(canvas, /attachPresetShapeDrawing\(root, apiRef\)/);
});

test("cloud, person, queue, document and speech bubble are plain shapes: one outline, or a group of two, and no text", () => {
  for (const [kind, parts] of [["cloud", 1], ["person", 2], ["queue", 2], ["document", 1], ["speech-bubble", 1]]) {
    const shape = buildPresetSkeleton(kind);
    assert.equal(shape.length, parts, kind);
    assert.ok(shape.every((part) => part.type !== "text" && !part.label), `${kind} has no text`);
    const outline = shape.at(-1);
    assert.deepEqual(outline.points[0], [0, 0], kind);
    assert.deepEqual(outline.points.at(-1), [0, 0], `${kind} is closed, so it can be filled`);
    assert.ok(rigidShapeKind(outline), `${kind} cannot be bent apart`);
    assert.equal(variantChildIdForElement(outline), kind);
  }
});

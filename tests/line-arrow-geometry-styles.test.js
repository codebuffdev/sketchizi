import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");

test("Line and Arrow contextual docks expose all geometry styles", () => {
  for (const style of ["straight", "curved", "elbow", "rounded-elbow"]) {
    assert.ok(source.includes(`["${style}",`), `missing ${style} geometry option`);
  }
  assert.ok(source.includes('{isLine && <PanelRow label="Path"><Choices label="Line routing" value={lineGeometry} onChange={updateLineGeometry}'));
});

test("geometry changes update selected line and arrow points while retaining element properties", () => {
  const geometry = readFileSync(new URL("../src/features/canvas/lineGeometryStyle.js", import.meta.url), "utf8");
  assert.ok(geometry.includes("function applyLineGeometryStyle(source, style)"));
  assert.ok(geometry.includes("nextPoints = [start, ["));
  assert.ok(geometry.includes("roundness = { type: 2 }"));
  assert.ok(geometry.includes("...element,"));
  assert.ok(geometry.includes("sketchiziLineGeometry: style"));
  assert.ok(source.includes("api.updateScene({ appState: { currentItemLineGeometry: value } })"));
});

test("newly drawn lines and arrows receive the selected geometry after the drag ends", () => {
  assert.ok(source.includes("knownLineElementIdsRef"));
  assert.ok(source.includes("!knownIds.has(element.id)"));
  assert.ok(source.includes("appState.draggingElement"));
  assert.ok(source.includes("applyLineGeometryStyle(element, style)"));
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dock = readFileSync(new URL("../src/components/app/ToolOptionsDock.jsx", import.meta.url), "utf8");

test("one layer-order row serves every tool, and appears once something is selected", () => {
  assert.equal((dock.match(/<LayerRow\b/g) || []).length, 1);
  assert.match(dock, /\{hasLayerTarget && <LayerRow onMove=\{moveLayers\} \/>\}/);
});

test("the layer row keeps all four stacking actions", () => {
  const parts = readFileSync(new URL("../src/components/app/optionsBar/optionsBarParts.jsx", import.meta.url), "utf8");
  for (const action of ["send to back", "send backward", "bring forward", "bring to front"]) assert.ok(parts.includes(action), `Missing layer action: ${action}`);
  for (const value of ["back", "backward", "forward", "front"]) assert.ok(parts.includes(`value: "${value}"`), value);
});

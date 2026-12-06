import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DOCK_SLOTS, isGroupedSlot } from "../src/components/app/primaryDockModel.js";

const dock = readFileSync(new URL("../src/components/app/PrimaryDock.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/styles/steel-mist.css", import.meta.url), "utf8");

test("every grouped slot opens its sub-tool flyout on hover/tap (no badge-only slots)", () => {
  assert.doesNotMatch(dock, /BADGE_SLOTS/);
  assert.match(dock, /const hasBadge = grouped;/);
  const grouped = DOCK_SLOTS.filter(isGroupedSlot).map((slot) => slot.id);
  for (const id of ["shapes", "connectors", "freehand", "text", "media", "selection", "eraser"]) {
    assert.ok(grouped.includes(id), `${id} should be a grouped slot`);
  }
});

test("flyouts wrap inside the viewport and the chevron badge is a compact 10px dot with a larger hit area", () => {
  assert.match(css, /flex-wrap: wrap/);
  assert.match(css, /max-width: min\(360px, calc\(100vw - 110px\)\)/);
  assert.match(css, /width: 10px; height: 10px/);
});

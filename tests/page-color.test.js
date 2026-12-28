import test from "node:test";
import assert from "node:assert/strict";
import { readablePageColor } from "../src/features/navigation/pageColor.js";
import { DARK_PRESETS, LIGHT_PRESETS, luminance } from "../src/features/navigation/appearanceModel.js";

test("every preset is used as it is; a colour the text cannot be read on is moved to the nearest that works", () => {
  for (const { color } of DARK_PRESETS) assert.equal(readablePageColor(color, true), color);
  for (const { color } of LIGHT_PRESETS) assert.equal(readablePageColor(color, false), color);
  for (const color of ["#ffffff", "#ff0000", "#3355ff"]) assert.ok(luminance(readablePageColor(color, true)) <= 0.205, color);
  for (const color of ["#000000", "#ff0000", "#3355ff"]) assert.ok(luminance(readablePageColor(color, false)) >= 0.815, color);
  assert.match(readablePageColor("#ff0000", true), /^#[0-9a-f]{2}0000$/);
});

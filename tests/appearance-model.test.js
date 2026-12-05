import test from "node:test";
import assert from "node:assert/strict";
import {
  DARK_PRESETS, LIGHT_PRESETS, displayToScene, findPreset, getDefaultDisplayColor, gridLineColor, isDefaultBackground, sceneToDisplay, colorsClose,
} from "../src/features/navigation/appearanceModel.js";
import { readFile } from "node:fs/promises";

test("palettes have six presets each and the defaults are the first presets", () => {
  assert.equal(DARK_PRESETS.length, 6); assert.equal(LIGHT_PRESETS.length, 6);
  assert.equal(getDefaultDisplayColor(true), "#121212"); assert.equal(getDefaultDisplayColor(false), "#f8f9fa");
});

test("theme default scene colours render as the specified default canvas colours", async () => {
  // canvasTheme.js imports @excalidraw, so read its constants from source.
  const source = await readFile(new URL("../src/features/navigation/canvasTheme.js", import.meta.url), "utf8");
  const light = source.match(/LIGHT_CANVAS_BACKGROUND = "(#[0-9a-f]{6})"/i)[1];
  const dark = source.match(/DARK_CANVAS_BACKGROUND = "(#[0-9a-f]{6})"/i)[1];
  assert.ok(isDefaultBackground(dark, true));
  assert.ok(isDefaultBackground(light, false));
  assert.equal(sceneToDisplay(dark, true), "#121212");
  assert.equal(light, "#f8f9fa");
});

test("every preset round-trips through the dark filter and is found again", () => {
  for (const preset of DARK_PRESETS) assert.equal(findPreset(displayToScene(preset.color, true), true)?.color, preset.color);
  for (const preset of LIGHT_PRESETS) assert.equal(findPreset(displayToScene(preset.color, false), false)?.color, preset.color);
  assert.equal(findPreset("#ff00aa", false), null);
});

test("grid line colour follows background luminance", () => {
  assert.equal(gridLineColor("#121212"), "rgba(255, 255, 255, 0.045)");
  assert.equal(gridLineColor("#f8f9fa"), "rgba(15, 23, 42, 0.06)");
  assert.ok(colorsClose("#121212", "#131313")); assert.ok(!colorsClose("#121212", "#202020"));
});

test("hamburger menu injects the appearance slot and the header portals the block into it", async () => {
  const menu = await readFile(new URL("../src/features/navigation/useNativeSketchiziMenu.js", import.meta.url), "utf8");
  assert.match(menu, /dataset\.sketchiziAppearanceSlot = "true"/);
  const block = await readFile(new URL("../src/features/navigation/HamburgerAppearanceBlock.jsx", import.meta.url), "utf8");
  assert.match(block, /\[data-sketchizi-appearance-slot\]/);
  assert.match(block, /createPortal\(/);
  for (const text of ["Appearance", "Reset", "Saved with drawing", "Light", "Dark", "System"]) assert.ok(block.includes(text), text);
});

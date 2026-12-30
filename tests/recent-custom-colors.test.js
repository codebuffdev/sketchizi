import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RECENT_CUSTOM_COLORS_KEY,
  addRecentCustomColor,
  createPickSession,
  normalizeRecentCustomColors,
} from "../src/features/navigation/recentCustomColors.js";

const PRESETS = ["#1e1e1e", "#7c828d", "#e05252", "#d9820b", "#3a9663", "#2b79c2", "#ffffff"];
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("recent custom colors use the documented storage key", () => {
  assert.equal(RECENT_CUSTOM_COLORS_KEY, "sketchizi.recentCustomColors");
});

test("normalize keeps valid unique hex colors, lowercased, max 3", () => {
  assert.deepEqual(normalizeRecentCustomColors(["#C026D3", "#c026d3", "nope", "#112233", "#445566", "#778899"]), ["#c026d3", "#112233", "#445566"]);
  assert.deepEqual(normalizeRecentCustomColors("garbage"), []);
});

test("adding a custom color prepends, dedupes and caps at 3", () => {
  let list = [];
  list = addRecentCustomColor(list, "#c026d3", { presets: PRESETS });
  list = addRecentCustomColor(list, "#112233", { presets: PRESETS });
  list = addRecentCustomColor(list, "#445566", { presets: PRESETS });
  assert.deepEqual(list, ["#445566", "#112233", "#c026d3"]);
  list = addRecentCustomColor(list, "#112233", { presets: PRESETS });
  assert.deepEqual(list, ["#112233", "#445566", "#c026d3"]);
  list = addRecentCustomColor(list, "#778899", { presets: PRESETS });
  assert.deepEqual(list, ["#778899", "#112233", "#445566"]);
});

test("preset colors and invalid values are never stored", () => {
  const list = ["#c026d3"];
  assert.equal(addRecentCustomColor(list, "#E05252", { presets: PRESETS }), list);
  assert.equal(addRecentCustomColor(list, "red", { presets: PRESETS }), list);
});

test("a drag inside one picker saves one color, when the picker closes", () => {
  let list = ["#aa0000"];
  let saves = 0;
  const session = createPickSession((color, presets) => { saves += 1; list = addRecentCustomColor(list, color, { presets }); });
  for (const shade of ["#c026d3", "#c026d4", "#c026d5"]) session.pick(shade, PRESETS);
  assert.deepEqual(list, ["#aa0000"], "nothing is saved on the way");
  session.end();
  session.end(); // the picker says "changed", then loses the focus
  assert.equal(saves, 1);
  assert.deepEqual(list, ["#c026d5", "#aa0000"]);
});

test("preferences hook re-exports the recent custom color API", () => {
  const source = read("../src/features/navigation/useSketchiziPreferences.js");
  assert.match(source, /useRecentCustomColors/);
  assert.match(source, /recentCustomColors\.js/);
  assert.match(source, /useRecentCustomColors\.js/);
});

test("dock renders the recent places before the picker and keeps the 7 presets", () => {
  const dock = read("../src/components/app/ToolOptionsDock.jsx");
  assert.match(dock, /const COLORS = \["#1e1e1e", "#7c828d", "#e05252", "#d9820b", "#3a9663", "#2b79c2", "#ffffff"\]/);
  assert.match(dock, /<RecentColors[^\n]*\/>\s*<ColorPicker label=\{`Custom/);
  assert.match(dock, /title="Custom color \(click to pick\)"/);
  assert.match(dock, /is-rainbow/);
});

test("a swatch keeps its exact color on hover and marks the selected one with a ring", () => {
  const css = read("../src/styles/drawing-dock.css");
  assert.match(css, /\.sk-opt-dot \{[^}]*background: var\(--sw\)/);
  assert.match(css, /\.sk-opt-swatch\.is-active \{ box-shadow: inset 0 0 0 2px var\(--dd-accent\); \}/);
  assert.doesNotMatch(css, /\.sk-opt-(swatch|dot)[^{]*:hover[^{]*\{[^}]*(filter|opacity|--sw)/);
});

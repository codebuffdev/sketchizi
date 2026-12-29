import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getPrimitive } from "../primitives.js";
import { LOAD_STEPS } from "../trafficSimulator.js";
import { normalizeSystemDesignTabState } from "../systemDesignTabState.js";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const bar = read("BottomBar.jsx");
const styles = read("systemDesign.css");

test("the bar names Starters, Test traffic and Code, and no icon stands alone", () => {
  for (const name of ["Starters", '"Test traffic"', "Code"]) assert.ok(bar.includes(name), name);
  assert.doesNotMatch(bar, /Auto-Layout|onAutoLayout|data-tooltip|Exit Studio/);
  assert.match(bar, /stroke="currentColor"/);
});

test("the tab uses the same surfaces, lines and inks as the drawing tools, in light and dark", () => {
  for (const pair of ["--sd-text: var(--dd-ink)", "--sd-border: var(--dd-line)", "--sd-surface: var(--dd-surface)", "--sd-soft: var(--dd-hover)", "--sd-accent: var(--dd-accent)"]) {
    assert.ok(styles.includes(pair), pair);
  }
  const dark = styles.slice(styles.indexOf(".sd-root.is-dark {"), styles.indexOf("}", styles.indexOf(".sd-root.is-dark {")));
  assert.doesNotMatch(dark, /--sd-(text|border|surface|card|soft):/, "dark surfaces come from the shared colors too");
});

test("every part in the bottom bar is a real part", () => {
  const kinds = JSON.parse(read("PartsBar.jsx").match(/COMMON_PARTS = (\[[^\]]*\])/)[1]);
  assert.equal(kinds.length, 8);
  for (const kind of kinds) assert.ok(getPrimitive(kind), kind);
});

test("every stop of the traffic slider survives saving, and the older loads are still among them", () => {
  for (const rps of LOAD_STEPS) assert.equal(normalizeSystemDesignTabState({ baseRps: rps }).baseRps, rps);
  for (const rps of [1000, 10000, 50000]) assert.ok(LOAD_STEPS.includes(rps));
});

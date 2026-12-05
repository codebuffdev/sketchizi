import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { EXIT_ZEN_GAP_PX, EXIT_ZEN_SHIFT_VAR, computeExitZenShift, watchExitZenOffset } from "../src/features/hud/zenExitOffset.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/zen-exit-collision.css");

test("shift is the exit button width plus a 10px gap, 0 when there is no button", () => {
  assert.equal(EXIT_ZEN_GAP_PX, 10);
  assert.equal(computeExitZenShift(112), 122);
  assert.equal(computeExitZenShift(112.2), 123); // never rounds into overlap
  for (const bad of [0, -4, NaN, undefined, null]) assert.equal(computeExitZenShift(bad), 0);
});

function fakeEnv(buttonWidth) {
  const props = new Map();
  const target = { style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) } };
  const button = { getBoundingClientRect: () => ({ width: buttonWidth }) };
  const doc = { querySelector: (sel) => (sel.includes("disable-zen-mode") ? button : { }), body: {} };
  const win = {
    getComputedStyle: () => ({ display: "flex" }),
    addEventListener() {}, removeEventListener() {},
    requestAnimationFrame: (fn) => { fn(); return 1; }, cancelAnimationFrame() {},
  };
  return { props, target, doc, win };
}

test("entering Zen writes the shift; leaving Zen clears it so the dock slides back", () => {
  const { props, target, doc, win } = fakeEnv(104);
  const stop = watchExitZenOffset({ target, active: true, doc, win });
  assert.equal(props.get(EXIT_ZEN_SHIFT_VAR), "114px");
  stop();
  assert.equal(props.has(EXIT_ZEN_SHIFT_VAR), false);
  watchExitZenOffset({ target, active: false, doc, win });
  assert.equal(props.has(EXIT_ZEN_SHIFT_VAR), false);
});

test("no exit button (or display:none) means no shift", () => {
  const env = fakeEnv(104);
  env.doc.querySelector = () => null;
  watchExitZenOffset({ target: env.target, active: true, doc: env.doc, win: env.win });
  assert.equal(env.props.has(EXIT_ZEN_SHIFT_VAR), false);
  const hiddenEnv = fakeEnv(104);
  hiddenEnv.win.getComputedStyle = () => ({ display: "none" });
  watchExitZenOffset({ target: hiddenEnv.target, active: true, doc: hiddenEnv.doc, win: hiddenEnv.win });
  assert.equal(hiddenEnv.props.has(EXIT_ZEN_SHIFT_VAR), false);
});

test("ZenHud measures only while Zen is on and attaches to the dock", () => {
  const hud = read("src/components/app/ZenHud.jsx");
  assert.match(hud, /watchExitZenOffset\(\{ target: dockRef\.current, active: Boolean\(isZenMode\)/);
  assert.match(hud, /className="sk-hud-dock" ref=\{dockRef\}/);
});

test("exit pill shares the Focus pill's edge, baseline, height, layer and centre line", () => {
  const block = css.slice(css.indexOf(".app.is-zen-mode .excalidraw .disable-zen-mode {"));
  assert.match(block, /position: fixed !important;/);
  assert.match(block, /right: var\(--sk-br-edge\) !important;/);
  assert.match(block, /bottom: var\(--sk-br-bottom\) !important;/);
  assert.match(block, /height: var\(--sk-br-h\) !important;/);
  assert.match(block, /align-items: center !important;/);
  assert.match(block, /z-index: 80 !important;/); // same layer as .sk-hud-dock
  assert.match(block, /border: var\(--hud-border/); // crisp border
  assert.match(block, /white-space: nowrap !important;/);
  // Same tokens the dock itself uses at both breakpoints.
  assert.match(css, /--sk-br-edge: calc\(20px \+ var\(--safe-right, 0px\)\);/);
  assert.match(css, /--sk-br-edge: calc\(var\(--ch-edge\) \+ var\(--safe-right, 0px\)\);[\s\S]*--sk-br-h: var\(--ch-pill-h\);/);
});

test("dock moves with translate and eases back to rest outside Zen", () => {
  assert.match(css, /\.app \.sk-hud-dock \{\s*translate: calc\(-1 \* var\(--sk-exit-zen-shift, 0px\)\) 0;/);
  assert.match(css, /\.app\.is-zen-mode \.sk-hud-dock \{\s*transition: translate 180ms/);
});

test("stylesheet loads before compact-hud.css (which must stay second-to-last) and compact-hud already transitions translate", () => {
  const app = read("src/App.jsx");
  const at = (name) => app.indexOf(`./styles/${name}`);
  assert.ok(at("zen-exit-collision.css") > 0 && at("zen-exit-collision.css") < at("compact-hud.css"));
  assert.match(read("src/styles/compact-hud.css"), /transition: opacity var\(--ch-fade-ms\) ease, translate 240ms/);
});

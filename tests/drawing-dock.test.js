import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const options = read("../src/components/app/ToolOptionsDock.jsx");
const primary = read("../src/components/app/PrimaryDock.jsx");
const parts = read("../src/components/app/optionsBar/optionsBarParts.jsx");
const css = read("../src/styles/drawing-dock.css");

test("drawing-dock.css is the only sheet that styles the tools and the options bar", () => {
  for (const gone of ["ipad-radial-tool-wheel", "contextual-dock-polish"]) assert.ok(!existsSync(new URL(`../src/styles/${gone}.css`, import.meta.url)), gone);
  // Other sheets may show, hide or fade the docks; none may restyle what is inside them.
  for (const file of readdirSync(new URL("../src/styles/", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "drawing-dock.css")) {
    assert.doesNotMatch(read(`../src/styles/${file}`), /sk-tool-(option|choice|opacity|layer|color|text)|sketchizi-tool-sidebar-(button|child|key|list|divider)\b(?!-rail)/, file);
  }
});

test("Escape closes the open menu or panel first, and only that", async () => {
  const listeners = [];
  globalThis.window = { addEventListener: (type, fn, capture) => listeners.push({ type, fn, capture }) };
  const { closeOnEscape } = await import("../src/features/hud/popoverEscape.js");
  delete globalThis.window;
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0].capture, true, "ahead of the editor, which would clear the selection");
  const press = (key = "Escape") => { const log = []; listeners[0].fn({ key, preventDefault: () => log.push("prevent"), stopImmediatePropagation: () => log.push("stop") }); return log; };
  const closed = [];
  const releaseA = closeOnEscape(() => closed.push("a"));
  const releaseB = closeOnEscape(() => closed.push("b"));
  assert.deepEqual(press("x"), []);
  assert.deepEqual(press(), ["prevent", "stop"]);
  releaseB();
  press();
  releaseA();
  assert.deepEqual(press(), [], "nothing open: Escape is left to the app");
  assert.deepEqual(closed, ["b", "a"]);
  assert.match(parts, /closeOnEscape\(\(\) => \{[\s\S]{0,400}close\(\);/);
  assert.match(primary, /closeOnEscape\(/);
});

test("a fill pattern chosen for a shape without a fill takes the stroke color", () => {
  assert.match(options, /fillColor === "transparent" \? \{ fillStyle: value, backgroundColor: strokeColor \} : \{ fillStyle: value \}/);
  assert.equal(options.match(/!\("fillStyle" in \w+\) && isShape/g).length, 2, "and the pattern is not reset to solid, for the selection or the next shape");
});

test("panels open outside the scrolling bar, so they are never clipped", () => {
  assert.ok(options.indexOf("<OptionsPanel label={panelLabel}") < options.indexOf('<div className="sk-opt-bar">'));
  assert.match(css, /\.sk-opt-bar \{[^}]*overflow: auto hidden/);
  assert.match(css, /\.sk-opt-panel \{[^}]*bottom: calc\(100% \+ 10px\)/);
});

test("the opacity and steadiness sliders work with mouse, touch and keyboard", () => {
  assert.match(parts, /role="slider" tabIndex=\{0\} aria-label=\{name\}/);
  for (const name of ["Opacity", "Steadiness"]) assert.match(parts, new RegExp(`<PercentSlider name="${name}"`));
  assert.match(parts, /setPointerCapture/);
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) assert.ok(parts.includes(key), key);
});

test("Excalidraw's tablet strip keeps only the actions the options bar does not have", () => {
  assert.match(css, /\.compact-action-item:not\(:has\(> \.ToolIcon_type_button\)/);
  assert.match(css, /\.compact-shape-actions-island \{[^}]*margin-left: 60px/, "and stays clear of the tools");
});

test("open windows close on Escape even with a shape selected, and ? opens one help window", () => {
  const src = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const escape = src("features/navigation/useSketchiziEscape.js");
  for (const name of ["collaboration", "templates", "export", "design", "shortcuts"]) assert.match(escape, new RegExp(`\\n    ${name}: \\(\\) => `), name);
  assert.match(escape, /openWindow \? closeOnEscape\(/);
  assert.match(src("features/auth/AuthenticationControl.jsx"), /return closeOnEscape\(\(\) => setDialogOpen\(false\)\);/);
  assert.match(src("features/navigation/useSketchiziPreferences.js"), /event\.stopImmediatePropagation\(\);\s*openPanel\("shortcuts"\);[\s\S]{0,60}addEventListener\("keydown", openShortcuts, true\)/);
});

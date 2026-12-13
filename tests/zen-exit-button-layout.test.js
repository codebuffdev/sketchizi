import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const css = read("src/styles/zen-exit-collision.css");
const hud = read("src/components/app/ZenHud.jsx");
const app = read("src/App.jsx");

test("Excalidraw's native Exit zen mode button is hidden", () => {
  assert.match(css, /\.excalidraw \.disable-zen-mode[\s\S]*?\.excalidraw button\[aria-label="Exit zen mode"\][\s\S]*?\{\s*display: none !important;/);
});

test("hiding is scoped to the exit button, not every .zen-mode-transition wrapper", () => {
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(selectors, /(^|,|\n)\s*\.excalidraw \.zen-mode-transition\s*(,|\{)/);
});

test("the Zen dock never shifts horizontally", () => {
  assert.equal(existsSync(new URL("../src/features/hud/zenExitOffset.js", import.meta.url)), false);
  assert.doesNotMatch(hud, /watchExitZenOffset|dockRef|sk-exit-zen-shift/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ""), /sk-exit-zen-shift|translate:\s*calc/);
});

test("Zen pill is a single toggle wired to the same handler as Alt+Z", () => {
  assert.match(hud, /onClick=\{onToggleZen\}/);
  assert.match(hud, /aria-pressed=\{isZenMode\}/);
  assert.match(app, /const toggleZenMode = useCallback\(\(\) => \{ if \(!isTodoTabActiveRef\.current\) setIsZenMode\(\(value\) => !value\); \}, \[\]\);/);
  assert.match(app, /event\.altKey && !event\.ctrlKey && !event\.metaKey && \(event\.code === "KeyZ"/);
  assert.match(app, /updateScene\?\.\(\{ appState: \{ zenModeEnabled: isZenMode \} \}\)/);
});

test("stylesheet still loads before compact-hud.css", () => {
  const at = (name) => app.indexOf(`./styles/${name}`);
  assert.ok(at("zen-exit-collision.css") > 0 && at("zen-exit-collision.css") < at("compact-hud.css"));
});

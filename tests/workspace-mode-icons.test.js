import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { iconKind, KIND_ICONS } from "../src/features/workspace/kindIcons.js";
import { welcomeChoice } from "../src/features/workspace/welcomeChoices.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("every kind of canvas has one drawing, the one of the welcome page", () => {
  const kinds = { infinite: "canvas", thinking: "thinking", "system-design": "system-design", network: "network", todo: "todo", markdown: "markdown" };
  for (const [mode, kind] of Object.entries(kinds)) assert.equal(welcomeChoice(mode).icon, KIND_ICONS[kind], mode);
  assert.equal(new Set(Object.values(KIND_ICONS)).size, 6);
  for (const old of ["frames", "infinity", "", undefined]) assert.equal(iconKind(old), "canvas", "boards with frames are Infinity canvases");
  const source = read("../src/features/workspace/WorkspaceModeIcon.jsx");
  assert.match(source, /width="15" height="15" viewBox="0 0 24 24"/);
  assert.match(source, /d=\{KIND_ICONS\[kind\]\}/);
});

test("the icons have the colors of the welcome page, dark and light", () => {
  const welcome = read("../src/styles/startup-canvas-chooser.css"), styles = read("../src/styles/canvas-tabs-graphite.css");
  const accent = (mode, light) => welcome.split("\n").filter((line) => line.startsWith(light ? ".app:is(.theme-light" : "[data-canvas")).join("\n")
    .match(new RegExp(`\\[data-canvas="${mode}"\\][^{}]*\\{ --accent: ([\\d ]+);`))[1];
  for (const kind of Object.keys(KIND_ICONS)) {
    const mode = kind === "canvas" ? "infinite" : kind;
    assert.equal(styles.match(new RegExp(`^\\.canvas-tab-icon--${kind} \\{ --ti: ([\\d ]+); \\}`, "m"))[1], accent(mode), kind);
    assert.equal(styles.match(new RegExp(`^:root:has\\(\\.app\\.theme-light\\) \\.canvas-tab-icon--${kind} \\{ --ti: ([\\d ]+); \\}`, "m"))[1], accent(mode, true), kind);
  }
  assert.doesNotMatch(styles, /--frames/);
});

test("tabs carry the glyph of their kind while the add control uses a plus", () => {
  const tabs = read("../src/components/app/CanvasTabs.jsx");
  assert.match(tabs, /WorkspaceModeIcon mode=\{tab\.isTodoTab \? "todo" : tab\.type\}/);
  assert.ok(tabs.includes("Create new tab"));
  assert.ok(tabs.includes('<path d="M12 5v14M5 12h14" />'));
});

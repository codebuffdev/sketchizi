import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const chooserCss = await readFile(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

test("Start with chooser exposes all primary workspace options", () => {
  for (const label of ["Infinity", "Pages", "Todo", "System Design", "Storyboards", "Thinking Board", "Markdown"]) {
    assert.match(appSource, new RegExp(`label: "${label}"`), `missing ${label} option`);
  }
  assert.match(appSource, /mode: "system-design"/);
  assert.match(appSource, /onClick=\{\(\) => chooseStartupCanvas\(choice\.mode\)\}/);
  assert.match(appSource, /Architect systems, simulate load & export stacks\./);
  assert.match(appSource, /mode: "storyboards"/);
  assert.match(appSource, /mode: "thinking"/);
  assert.match(appSource, /Brainstorm, connect ideas, and map out messy thoughts\./);
  assert.match(appSource, /Sequence multi-frame boards & step-by-step walkthroughs\./);
});

test("System Design startup choice closes the chooser and opens the active workspace", () => {
  const choiceStart = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const choiceEnd = appSource.indexOf("// \"Open Local File\"", choiceStart);
  assert.notEqual(choiceStart, -1);
  assert.notEqual(choiceEnd, -1);
  const choiceHandler = appSource.slice(choiceStart, choiceEnd);
  assert.match(choiceHandler, /setStartupChooserOpen\(false\)/);
  assert.match(choiceHandler, /if \(mode === "system-design"\)\s*\{\s*systemDesign\.open\(\);\s*return;/);
  assert.match(choiceHandler, /if \(mode === "todo"\)\s*\{\s*openTodoTab\(\);/);
  assert.match(choiceHandler, /sketchizi:choose-canvas-mode/);
});

test("six-card chooser is a balanced 3x2 grid, responsive, without changing file-open layout", () => {
  assert.match(chooserCss, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /max-width: 1023px/);
  assert.match(chooserCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /\.startup-canvas-options-open\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /border-color: #059669/);
});

test("Storyboards startup choice opens its own frames-type tab and no blank canvas first", () => {
  const start = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const handler = appSource.slice(start, appSource.indexOf("// \"Open Local File\"", start));
  const branch = handler.indexOf('mode === "storyboards"');
  assert.notEqual(branch, -1);
  assert.ok(branch < handler.indexOf("createCanvasTab({ type: mode ==="), "storyboards branches before the blank-canvas fallback");
  assert.match(handler, /mode === "storyboards"\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: "frames" \}\);\s*return;/);
  assert.match(chooserCss, /max-width: 1023px/);
  assert.match(chooserCss, /width: min\(1240px/);
});

test("Thinking Board startup choice opens its own thinking tab and no blank canvas first", () => {
  const start = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const handler = appSource.slice(start, appSource.indexOf("// \"Open Local File\"", start));
  const branch = handler.indexOf('mode === "thinking"');
  assert.notEqual(branch, -1);
  assert.ok(branch < handler.indexOf("createCanvasTab({ type: mode ==="), "thinking branches before the blank-canvas fallback");
  assert.match(handler, /mode === "thinking"\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: "thinking" \}\);\s*return;/);
  assert.match(chooserCss, /\.startup-canvas-option-thinking \{ --accent: 45 212 191; \}/);
});

test("welcome card docks a Developer status bar: storage readout, BYODB tagline and Configure Dev Mode trigger", async () => {
  for (const text of ["startup-canvas-devbar", "Storage:", "welcomeDev.tagline", "welcomeDev.cta", "startup-canvas-dev-badge", "startup-canvas-body"]) {
    assert.ok(appSource.includes(text), `missing: ${text}`);
  }
  // The trigger opens the Custom Postgres drawer, and the 5-card grid + 2-button file row are untouched.
  assert.match(appSource, /className="startup-canvas-devbar-cta" onClick=\{\(\) => setByodbModalOpen\(true\)\}/);
  assert.equal((appSource.match(/startup-canvas-option startup-canvas-option-wide/g) || []).length, 2);
  // The status bar is the foot of the left rail, not a full-width strip under the canvases.
  assert.match(chooserCss, /\.startup-canvas-devbar \{[^}]*flex-direction: column[^}]*border-top: 1px solid var\(--w-line\)/);
  assert.match(chooserCss, /\.startup-canvas-layout \{[^}]*grid-template-columns: 296px minmax\(0, 1fr\)/);
  assert.match(chooserCss, /width: min\(1240px/);
  assert.match(chooserCss, /\.app\.startup-chooser-active \.byodb-inspector[^{]*\{ z-index: 1900/, "the drawer must open above the welcome backdrop");

  const { deriveWelcomeDevFooter, endpointPortLabel } = await import("../src/features/workspace/welcomeDevFooter.js");
  const local = deriveWelcomeDevFooter({ mode: "local_browser", url: "" });
  assert.deepEqual(local, { connected: false, dot: "off", storage: "Local Browser Storage", tagline: "Go limitless with BYODB", cta: "Configure Dev Mode", badge: null, openRemote: { label: "Open Cloud File", hint: "Browse your Saved Files", icon: "cloud" } });
  const on = deriveWelcomeDevFooter({ mode: "custom_postgres", url: "http://localhost:8090" });
  assert.deepEqual(on, { connected: true, dot: "on", storage: "Custom Postgres (:8090)", tagline: "Go limitless with BYODB", cta: "Manage Dev Mode", badge: "Postgres :8090 Active", openRemote: { label: "Open Dev Storage", hint: "Browse Postgres :8090", icon: "database" } });
  assert.equal(deriveWelcomeDevFooter({ mode: "custom_postgres", url: "" }).storage, "Custom Postgres", "external URI has no sidecar port");
  assert.equal(endpointPortLabel("localhost:9000/"), ":9000");
});

test("Open Cloud File becomes Open Dev Storage while Developer Mode is connected", async () => {
  assert.match(appSource, /welcomeDev\.openRemote\.label/);
  assert.match(appSource, /is-dev-storage/);
  const { deriveWelcomeDevFooter } = await import("../src/features/workspace/welcomeDevFooter.js");
  assert.equal(deriveWelcomeDevFooter({ mode: "neon_cloud" }).openRemote.label, "Open Cloud File");
  assert.equal(deriveWelcomeDevFooter({ mode: "custom_postgres", url: "" }).openRemote.label, "Open Dev Storage");
});

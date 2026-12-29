import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const chooserCss = await readFile(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

test("Start with chooser exposes all primary workspace options", () => {
  for (const label of ["Infinity", "Todo", "System Design", "Brainstorming", "Notebook"]) {
    assert.match(appSource, new RegExp(`label: "${label}"`), `missing ${label} option`);
  }
  assert.match(appSource, /mode: "system-design"/);
  assert.match(appSource, /onClick=\{\(\) => chooseStartupCanvas\(choice\.mode\)\}/);
  assert.match(appSource, /Architect systems, simulate load & export stacks\./);
  assert.doesNotMatch(appSource, /mode: "storyboards"/); // any canvas has slides
  assert.doesNotMatch(appSource, /mode: "pages"/); // frames took its place
  assert.match(appSource, /mode: "thinking"/);
  assert.match(appSource, /Collect ideas, connect them and sort them out\./);
});

test("System Design startup choice closes the chooser and opens a System Design tab, not a plain canvas", () => {
  const choiceStart = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const choiceEnd = appSource.indexOf("// \"Open Local File\"", choiceStart);
  assert.notEqual(choiceStart, -1);
  assert.notEqual(choiceEnd, -1);
  const choiceHandler = appSource.slice(choiceStart, choiceEnd);
  assert.match(choiceHandler, /setStartupChooserOpen\(false\)/);
  assert.match(choiceHandler, /\["thinking", "network", "markdown", "system-design"\]\.includes\(mode\)\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: mode \}\);\s*return;/);
  assert.match(choiceHandler, /if \(mode === "todo"\)\s*\{\s*openTodoTab\(\);/);
});

test("six-card chooser is a balanced 3x2 grid, responsive, without changing file-open layout", () => {
  assert.match(chooserCss, /grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /max-width: 1023px/);
  assert.match(chooserCss, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /\.startup-canvas-options-open\s*\{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(chooserCss, /border-color: #059669/);
});

test("the chooser is responsive", () => {
  assert.match(chooserCss, /max-width: 1023px/);
  assert.match(chooserCss, /width: min\(1240px/);
});

test("Thinking Board startup choice opens its own thinking tab and no blank canvas first", () => {
  const start = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const handler = appSource.slice(start, appSource.indexOf("// \"Open Local File\"", start));
  const branch = handler.indexOf('["thinking"');
  assert.notEqual(branch, -1);
  assert.ok(branch < handler.indexOf("createCanvasTab();"), "thinking branches before the blank-canvas fallback");
  assert.match(handler, /\["thinking", "network", "markdown", "system-design"\]\.includes\(mode\)\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: mode \}\);\s*return;/);
  assert.match(chooserCss, /\.startup-canvas-option-thinking \{ --accent: 45 212 191; \}/);
});

test("Dev Mode is an icon beside the open-file buttons, and names the storage in use", async () => {
  for (const text of ["files are kept in ${welcomeDev.storage}", "aria-label={welcomeDev.cta}", "startup-canvas-dev-badge", "startup-canvas-body"]) {
    assert.ok(appSource.includes(text), `missing: ${text}`);
  }
  // The button opens the Custom Postgres drawer; the three buttons for files follow it: this browser, this computer, the cloud.
  assert.match(appSource, /onClick=\{\(\) => setByodbModalOpen\(true\)\} aria-label=\{welcomeDev\.cta\}/);
  assert.equal((appSource.match(/startup-canvas-option startup-canvas-option-wide/g) || []).length, 4);
  assert.doesNotMatch(appSource, /startup-canvas-devbar/); // it took the foot of the rail
  assert.match(chooserCss, /\.startup-canvas-layout \{[^}]*grid-template-columns: 296px minmax\(0, 1fr\)/);
  assert.match(chooserCss, /width: min\(1240px/);
  assert.match(appSource, /<DeveloperStudioInspector [^>]*centered=\{startupChooserOpen \|\| noOpenCanvas\}/, "over the welcome screen it is a window in the middle");
  assert.match(await readFile(new URL("../src/features/workspace/developer-studio-inspector.css", import.meta.url), "utf8"), /\.byodb-backdrop \{[^}]*z-index: 1900/, "and above the welcome backdrop");

  const { deriveWelcomeDevFooter, endpointPortLabel } = await import("../src/features/workspace/welcomeDevFooter.js");
  const local = deriveWelcomeDevFooter({ mode: "local_browser", url: "" });
  assert.deepEqual(local, { connected: false, storage: "Local Browser Storage", cta: "Configure Dev Mode", badge: null, openRemote: { label: "Open Cloud File", hint: "Browse your Saved Files", icon: "cloud" } });
  const on = deriveWelcomeDevFooter({ mode: "custom_postgres", url: "http://localhost:8090" });
  assert.deepEqual(on, { connected: true, storage: "Custom Postgres (:8090)", cta: "Manage Dev Mode", badge: "Postgres :8090 Active", openRemote: { label: "Open Dev Storage", hint: "Browse Postgres :8090", icon: "database" } });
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

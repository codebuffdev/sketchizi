import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const pageSource = await readFile(new URL("../src/features/workspace/WelcomePage.jsx", import.meta.url), "utf8");
const choicesSource = await readFile(new URL("../src/features/workspace/welcomeChoices.js", import.meta.url), "utf8");
const chooserCss = await readFile(new URL("../src/styles/startup-canvas-chooser.css", import.meta.url), "utf8");

test("Start with chooser exposes all primary workspace options", () => {
  for (const label of ["Infinity", "Todo", "System Design", "Brainstorming", "Notebook"]) {
    assert.match(choicesSource, new RegExp(`label: "${label}"`), `missing ${label} option`);
  }
  assert.match(choicesSource, /mode: "system-design"/);
  assert.match(pageSource, /onClick: \(\) => onChoose\(choice\.mode\)/);
  assert.match(appSource, /onChoose=\{chooseStartupCanvas\}/);
  assert.match(choicesSource, /Architect systems, simulate load & export stacks\./);
  assert.doesNotMatch(choicesSource, /mode: "storyboards"/); // any canvas has slides
  assert.doesNotMatch(choicesSource, /mode: "pages"/); // frames took its place
  assert.match(choicesSource, /mode: "thinking"/);
  assert.match(choicesSource, /Collect ideas, connect them and sort them out\./);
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

test("Thinking Board startup choice opens its own thinking tab and no blank canvas first", () => {
  const start = appSource.indexOf("const chooseStartupCanvas = useCallback");
  const handler = appSource.slice(start, appSource.indexOf("// \"Open Local File\"", start));
  const branch = handler.indexOf('["thinking"');
  assert.notEqual(branch, -1);
  assert.ok(branch < handler.indexOf("createCanvasTab();"), "thinking branches before the blank-canvas fallback");
  assert.match(handler, /\["thinking", "network", "markdown", "system-design"\]\.includes\(mode\)\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: mode \}\);\s*return;/);
  assert.match(chooserCss, /\[data-canvas="thinking"\] \{ --accent: 45 212 191; \}/);
});

test("Dev Mode is a button beside the open-file buttons, and names the storage in use", async () => {
  for (const text of ["files are kept in ${dev.storage}", "aria-label={dev.cta}", "startup-canvas-dev-badge", "startup-canvas-body"]) {
    assert.ok(pageSource.includes(text), `missing: ${text}`);
  }
  // The button opens the Custom Postgres drawer; the three buttons for files follow it: this browser, this computer, the cloud.
  assert.match(pageSource, /onClick=\{onDevMode\} aria-label=\{dev\.cta\}/);
  for (const wired of ["onDevMode={() => setByodbModalOpen(true)}", "onBrowserFiles={() => setBrowserFilesOpen(true)}", "onLocalFile={openLocalFileFromStartup}", "onRemoteFiles={openDashboard}"]) assert.ok(appSource.includes(wired), wired);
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
  assert.match(pageSource, /dev\.openRemote\.label/);
  assert.match(pageSource, /is-dev-storage/);
  const { deriveWelcomeDevFooter } = await import("../src/features/workspace/welcomeDevFooter.js");
  assert.equal(deriveWelcomeDevFooter({ mode: "neon_cloud" }).openRemote.label, "Open Cloud File");
  assert.equal(deriveWelcomeDevFooter({ mode: "custom_postgres", url: "" }).openRemote.label, "Open Dev Storage");
});

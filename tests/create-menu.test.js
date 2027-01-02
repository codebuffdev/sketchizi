import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const styleEntry = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const files = readFileSync(new URL("../src/features/files/useFileManager.js", import.meta.url), "utf8");

test("Studio actions and new-drawing confirmation stay wired", () => {
  // Studios open from the More Tools panel and from the command registry.
  assert.match(app, /onOpenKubernetesStudio=\{\(\) => \{ togglePanel\("more-tools"\); setKubernetesStudioOpen\(true\); \}\}/);
  assert.match(app, /onOpenDockerComposeStudio=\{\(\) => \{ togglePanel\("more-tools"\); setDockerStudioOpen\(true\); \}\}/);
  assert.match(app, /openKubernetesStudio: \(\) => setKubernetesStudioOpen\(true\)/);
  assert.match(app, /openDockerComposeStudio: \(\) => setDockerStudioOpen\(true\)/);
  assert.match(files, /const createNewFile = async \(\) => \{[\s\S]*confirmCanvasReplacement\("create a new drawing"\)/);
  assert.doesNotMatch(app, /devopsStudioMenuOpen|setDevopsStudioMenuOpen/);
});

test("Canvas keeps its normal interaction path without a second menu listener", () => {
  assert.match(app, /<section className="desktop-canvas-region" aria-label="Canvas workspace">/);
  assert.doesNotMatch(app, /onPointerDownCapture=\{\(\) => \{ if \(devopsStudioMenuOpen\)/);
  // Opening any panel closes the native menu first.
  assert.match(app, /onBeforeOpenPanel=\{closeNativeMenu\}/);
});

test("document identity distinguishes cloud-backed drawings from local files", () => {
  const header = readFileSync(new URL("../src/components/app/DesktopAppHeader.jsx", import.meta.url), "utf8");
  const css = readFileSync(new URL("../src/styles/document-location.css", import.meta.url), "utf8");
  // The tab menu's one status line names where the document lives: Saved Files, disk, or this browser only.
  assert.match(header, /"Saved to disk"\)\s*: currentDocumentInBrowser \? BROWSER_FILE_LABEL : BROWSER_DRAFT_LABEL/);
  assert.match(header, /const documentStatusLabel = isCloudDocument/);
  assert.match(header, /cloudStatusLabels\[cloudSaveState\]/);
  assert.match(css, /\.desktop-app-document-location/);
  assert.match(styleEntry, /@import "\.\/styles\/document-location\.css";/);
});

test("floating header does not block context-panel close actions", () => {
  const css = readFileSync(new URL("../src/styles/canvas-first-header.css", import.meta.url), "utf8");
  assert.match(css, /\.desktop-context-region \.desktop-validation-host/);
  assert.match(css, /padding-top: calc\(68px \+ var\(--safe-top, 0px\)\)/);
  assert.doesNotMatch(css, /\.sketchizi-layers-panel/);
});

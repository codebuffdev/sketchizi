import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createCloudDocument, sanitizeCloudAppState } from "../src/features/workspace/cloudDocument.js";
import { readAppSource } from "./helpers/app-source.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Tool menu only contains tools not already on the dock and uses labeled SVG icons", async () => {
  const menu = await read("../src/components/app/MoreTools.jsx");
  const styles = await read("../src/styles/header-redesign.css");
  assert.match(menu, /aria-label="Tool"/);
  assert.match(menu, /className="tool-trigger-icon"/);
  assert.match(menu, /<span>Tool<\/span>/);
  assert.match(menu, /function ToolIcon\(/);
  assert.match(menu, /<ToolIcon name=\{tool\} \/>/);
  assert.match(menu, /\["image", "Insert image", "9"\]/);
  assert.match(menu, /\["frame", "Frame tool", "F"\]/);
  assert.match(menu, /\["embeddable", "Web Embed", ""\]/);
  assert.match(menu, /\["laser", "Laser pointer", "K"\]/);
  assert.match(menu, /\["lasso", "Lasso selection", ""\]/);
  assert.doesNotMatch(menu, /Draw to shape|Bucket fill|Text to diagram|Mermaid to Excalidraw|Wireframe to code|more-tools-section-title/);
  assert.match(styles, /content: none;/);
});

test("editor toolbar uses recognizable icons for workspaces, AI Ask, and validation", async () => {
  const app = await readAppSource();
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /aria-label="AI Assistant"[\s\S]*?aria-expanded=\{Boolean\(aiAskOpen\)\}[\s\S]*?className="desktop-app-ai-trigger-spark"/); // the letters "AI" and a spark
  assert.doesNotMatch(app, /ai-ask-toggle-label/);
  const registry = await read("../src/features/commands/commandRegistry.js");
  assert.doesNotMatch(registry, /Validate Architecture|architecture-validation/);
  assert.doesNotMatch(app, /<span className="ai-ask-toggle-icon" aria-hidden="true">✳<\/span>/);
  assert.doesNotMatch(app, /<span className="architecture-validation-toggle-icon">✓<\/span>/);
});

test("the retired /workspace page maps onto the in-app Dashboard deep link", async () => {
  const root = await read("../src/main.jsx");
  const state = await read("../src/features/workspace/dashboardOpenState.js");
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  const auth = await read("../src/features/auth/AuthenticationControl.jsx");
  const redirects = await read("../public/_redirects");
  assert.match(root, /isLegacyWorkspacePath\(window\.location\.pathname\)/);
  assert.match(root, /DASHBOARD_RETURN_URL/);
  assert.doesNotMatch(root, /WorkspaceDashboard|workspaceRoute/);
  assert.match(state, /DASHBOARD_RETURN_URL = `\/\?\$\{DASHBOARD_QUERY_PARAM\}=1`/);
  assert.match(state, /\^\\\/workspace\(\?:\\\/\|\$\)/);
  assert.match(header, /consumeDashboardDeepLink\(\)/);
  assert.match(header, /returnTo: DASHBOARD_RETURN_URL/);
  assert.match(header, /sketchizi:auth-required/);
  assert.doesNotMatch(auth, /\/workspace/);
  assert.match(redirects, /^\/workspace\s+\/\?dashboard=1\s+302$/m);
  assert.match(redirects, /^\/workspace\/\*\s+\/\?dashboard=1\s+302$/m);
});

test("Cloud Files entry points open the Dashboard instead of navigating", async () => {
  const app = await readAppSource();
  const tabs = await read("../src/hooks/useWorkspaceTabs.js");
  const strip = await read("../src/components/app/CanvasTabs.jsx");
  assert.match(app, /startup-canvas-option-wide\$\{welcomeDev\.connected \? " is-dev-storage" : ""\}`\} onClick=\{openDashboard\}/);
  assert.match(app, /onClick=\{openDashboard\} aria-label="Open Dashboard"/);
  assert.match(tabs, /const openDashboard = useCallback\(\(\) => \{\s*requestOpenDashboard\(\);/);
  assert.doesNotMatch(tabs, /location\.assign\("\/workspace"\)/);
  assert.match(strip, /\["open-saved", "Saved Files"/);
  assert.match(app, /options\?\.type === "open-saved"\) \{ openDashboard\(\)/);
});

test("Workspace client does not depend on the separate AI service warm-up", async () => {
  const source = await read("../src/features/workspace/workspaceClient.js");
  assert.doesNotMatch(source, /backendWarmup|ensureBackendReady/);
  assert.match(source, /const PREFIX = "\/api\/workspace"/);
  assert.match(source, /from "\.\.\/auth\/csrfClient\.js"/);
  assert.match(await read("../src/features/auth/csrfClient.js"), /const CSRF_URL = "\/api\/auth\/csrf"/);
});

test("Vite development middleware routes Workspace API calls through the Pages Function", async () => {
  const source = await read("../vite.config.js");
  assert.match(source, /import \{ onRequest as workspaceGateway \} from "\.\/functions\/api\/workspace\/\[\[path\]\]\.js"/);
  assert.match(source, /const isWorkspace = path === "\/api\/workspace" \|\| path\.startsWith\("\/api\/workspace\/"\)/);
  assert.match(source, /: isWorkspace\s*\? workspaceGateway/);
});

test("service worker always sends Workspace API requests to the network", async () => {
  const source = await read("../public/service-worker.js");
  assert.match(source, /"\/api\/workspace"/);
  assert.match(source, /Personalized APIs must always reach the network/);
});

test("New file detaches from an open Saved Files diagram before clearing the canvas", async () => {
  const files = await read("../src/features/files/useFileManager.js");
  const app = await readAppSource();
  assert.match(files, /dispatchEvent\(new CustomEvent\("sketchizi:detach-cloud-document"\)\)/);
  assert.match(files, /forgetCloudLink\(\);/);
  assert.match(app, /addEventListener\("sketchizi:detach-cloud-document", detachCloudDocument\)/);
  assert.match(app, /cloudSessionRef\.current = \{ active: false, diagramId: "", projectId: "", revision: null, name: "" \}/);
  assert.match(app, /setCloudSaveState\(\{ state: "inactive", error: "" \}\)/);
});

test("cloud diagrams open in the existing editor and autosave with revision protection", async () => {
  const app = await readAppSource();
  const client = await read("../src/features/workspace/workspaceClient.js");
  const dashboard = await read("../src/features/workspace/WorkspaceDashboard.jsx");
  assert.match(app, /cloudDiagramId/);
  assert.match(app, /workspaceClient\.getDiagram\(cloudDiagramId\)/);
  assert.match(app, /workspaceClient\.saveDiagram\(session\.diagramId, revision, \{ \.\.\.document, activityHistory:/);
  assert.match(app, /if \(!hasCloudSceneChange\(elements\)\) return;/);
  assert.match(app, /cloudSceneReadyRef\.current/);
  assert.doesNotMatch(app, /allowEmpty: true/);
  assert.ok(app.includes("isRevisionConflict(error)"));
  assert.ok(app.includes('state: "conflict"'));
  assert.ok(app.includes(">Reload latest version</button>"));
  assert.ok(app.includes("`Saving to ${target}…`") && app.includes('"Saved Files"'));
  assert.match(app, />Retry save<\/button>/);
  assert.match(app, />Download backup<\/button>/);
  assert.match(dashboard, /cloudDiagramId=/);
  assert.doesNotMatch(dashboard, /Cloud editor integration is the next phase/);
  assert.match(client, /saveDiagram: \(diagramId, revision, document\)/);
  assert.match(client, /"if-match": String\(revision\)/);
});


test("the editor is the only app route; Dashboard is an overlay, not a page", async () => {
  const source = await read("../src/main.jsx");
  assert.match(source, /return <PhoneAccessGate><App \/><\/PhoneAccessGate>/);
  assert.doesNotMatch(source, /fetchCurrentUser|WorkspaceDashboard|"\/workspace"/);
});

test("cloud-opened diagrams use their saved name in the editor identity", async () => {
  const source = await readAppSource();
  assert.match(source, /currentDocumentName=\{cloudSessionRef\.current\.active && !cloudDetached \? cloudDocumentName/);
  assert.match(source, /setCloudDetached\(true\)/);
  assert.match(source, /setCloudDocumentName\(loadedCloudName\)/);
  assert.match(await read("../src/features/workspace/cloudFileTab.js"), /name: diagram\.name \|\| "Cloud diagram"/);
  const stylesheet = await read("../src/features/workspace/workspace.css");
  assert.match(stylesheet, /cloud-editor-save-status:not\(\.cloud-editor-save-status-error\):not\(\.cloud-editor-save-status-conflict\)\s*\{display:none!important\}/);
});


test("editor exposes an explicit Save to Cloud action and creates a cloud diagram from the current document", async () => {
  const app = await readAppSource();
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  const dialog = await read("../src/features/workspace/CloudSaveDialog.jsx");
  assert.match(header, /canvas-tabs-active-menu-action-button/);
  assert.ok(header.includes('"Save to Saved Files"'));
  assert.match(header, /onSaveToCloud\?\.\(\)/);
  assert.match(app, /workspaceClient\.createDiagram\(/);
  assert.match(app, /createCloudDocument\(/);
  assert.doesNotMatch(app, /searchParams\.set\("cloudDiagramId"/, "a link in the address would open this file at every reload");
  assert.match(dialog, /workspaceClient\.listProjects\(\)/);
  assert.match(dialog, /Save to Saved Files/);
});


test("Workspace API requests time out instead of leaving save operations pending forever", async () => {
  const client = await read("../src/features/workspace/workspaceClient.js");
  const dialog = await read("../src/features/workspace/CloudSaveDialog.jsx");
  const app = await readAppSource();
  assert.match(client, /REQUEST_TIMEOUT_MS = 12000/);
  assert.match(client, /signal: timeoutSignal\(timeout\)/);
  assert.match(await read("../src/features/auth/csrfClient.js"), /AbortSignal\.timeout\(FETCH_TIMEOUT_MS\)/);
  assert.match(client, /Saved Files request timed out/);
  assert.doesNotMatch(dialog, /MAX_DOCUMENT_BYTES/);
  assert.match(app, /resolveCloudLimitBytes\(limits\)/);
  assert.match(app, /inspectCloudPayload\(/);
  assert.match(app, /Saved Files limit/);
});



test("cloud document excludes deleted elements and unreferenced cached files", () => {
  const api = {
    getSceneElements: () => [
      { id: "visible-image", type: "image", fileId: "used-file" },
      { id: "deleted-image", type: "image", fileId: "deleted-file", isDeleted: true },
    ],
    getAppState: () => ({ viewBackgroundColor: "#fff" }),
    getFiles: () => ({
      "used-file": { id: "used-file", dataURL: "data:image/png;base64,small" },
      "deleted-file": { id: "deleted-file", dataURL: "data:image/png;base64,deleted" },
      "orphan-file": { id: "orphan-file", dataURL: "data:image/png;base64,unused" },
    }),
  };
  const document = createCloudDocument({ api });
  assert.deepEqual(document.elements.map((element) => element.id), ["visible-image"]);
  assert.deepEqual(Object.keys(document.files), ["used-file"]);
});

test("cloud document refuses to save an empty canvas", () => {
  const api = {
    getSceneElements: () => [],
    getAppState: () => ({}),
    getFiles: () => ({ "stale-file": { id: "stale-file", dataURL: "data:image/png;base64,unused" } }),
  };
  assert.throws(() => createCloudDocument({ api }), /canvas is empty/i);
});

test("existing cloud diagrams can still be saved after all visible elements are deleted", () => {
  const api = {
    getSceneElements: () => [],
    getAppState: () => ({}),
    getFiles: () => ({ "stale-file": { id: "stale-file", dataURL: "data:image/png;base64,unused" } }),
  };
  const document = createCloudDocument({ api, allowEmpty: true });
  assert.deepEqual(document.elements, []);
  assert.deepEqual(document.files, {});
});


test("cloud document sanitizes Excalidraw runtime appState before persistence and restore", () => {
  const collaborators = new Map([["user-1", { username: "Example" }]]);
  const appState = sanitizeCloudAppState({
    viewBackgroundColor: "#fff",
    scrollX: 12,
    scrollY: -8,
    zoom: { value: 1.25 },
    gridModeEnabled: true,
    currentItemFontFamily: 3,
    collaborators,
    selectedElementIds: { element1: true },
    openMenu: "canvas",
  });
  assert.deepEqual(appState, {
    viewBackgroundColor: "#fff",
    scrollX: 12,
    scrollY: -8,
    zoom: { value: 1.25 },
    gridModeEnabled: true,
    currentItemFontFamily: 3,
  });
  assert.equal(Object.hasOwn(appState, "collaborators"), false);
  assert.equal(Object.hasOwn(appState, "selectedElementIds"), false);
});


test("cloud-save enforces the role limit (4 MB admin / 2 MB standard) with a deferred optimize prompt", async () => {
  const app = await readAppSource();
  const dialog = await read("../src/features/workspace/CloudSaveDialog.jsx");
  assert.match(app, /resolveCloudLimitBytes\(limits\)/);
  assert.match(app, /askCloudOptimize\(/);
  assert.match(dialog, /workspaceClient\.getLimits\(\)/);
  assert.match(dialog, /Administrator accounts can save up to 4 MB/);
  assert.match(dialog, /Standard accounts can save up to 2 MB/);
  assert.doesNotMatch(dialog, /MAX_DOCUMENT_BYTES/);
});


test("reopening an existing cloud tab always fetches the authoritative cloud document", async () => {
  const app = await readAppSource();
  const existingTabBranch = app.slice(
    app.indexOf("if (existingCloudTab) {"),
    app.indexOf("} else {", app.indexOf("if (existingCloudTab) {")),
  );
  assert.match(existingTabBranch, /applyCanvasTabSnapshot\(existingCloudTab\)/);
  assert.match(existingTabBranch, /cloudLoadStartedRef\.current = false/);
  assert.match(existingTabBranch, /cloudSessionRef\.current = \{ active: false/);
  assert.match(existingTabBranch, /cloudDetachedRef\.current = true/);
  assert.match(existingTabBranch, /setCloudSaveState\(\{ state: "loading", error: "" \}\)/);
  assert.doesNotMatch(existingTabBranch, /cloudLoadStartedRef\.current = true/);
});

test("cloud deep-link hydration is not overwritten by the generic active-tab snapshot effect", async () => {
  const app = await readAppSource();
  assert.match(app, /cloudHydrationPendingTabIdRef = useRef\(""\)/);
  assert.match(app, /cloudHydrationPendingTabIdRef\.current = existingCloudTab\.id/);
  const activeTabEffectStart = app.indexOf("useEffect(() => {\n    if (!apiReady || !apiRef.current) return;");
  const activeTabEffect = app.slice(activeTabEffectStart, app.indexOf("const switchCanvasTab", activeTabEffectStart));
  assert.match(activeTabEffect, /cloudHydrationPendingTabIdRef\.current === activeCanvasId/);
  assert.match(activeTabEffect, /cloudHydrationPendingTabIdRef\.current = ""/);
  assert.match(activeTabEffect, /return;/);
});

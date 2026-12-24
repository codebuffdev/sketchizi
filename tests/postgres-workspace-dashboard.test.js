import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Dashboard opens in-app from the popover and every cloud entry point; cloud mode requires sign-in", async () => {
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /import PostgresWorkspaceDashboard from/);
  assert.match(header, /onOpenDashboard=\{\(\) => \{ void openDashboardOverlay\(\); \}\}/);
  assert.match(header, /<PostgresWorkspaceDashboard\s+open=\{isDashboardOpen\}/);
  assert.match(header, /onOpenChapter=\{\(project, chapter\) => \{ setIsDashboardOpen\(false\); return onOpenWorkspaceDiagram/);
  assert.match(header, /if \(!isCustomPostgres\) \{\s*try \{\s*const \{ authenticated \} = await fetchCurrentUser\(\)/);
});

test("the dashboard is about files: Home with recent files and projects, one menu per file and project", async () => {
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  for (const text of ["Recent", "Projects", "New file", "New project", "Move to project…", "Duplicate", "Download project", "Delete project", "Search files and projects", "Back to canvas", "Open now"]) {
    assert.ok(source.includes(text), `missing: ${text}`);
  }
  for (const gone of ["Synced Volume", "Last Sync", "Project Size", "formatChapterLabel", "New chapter"]) assert.ok(!source.includes(gone), `still there: ${gone}`);
  assert.match(source, /buildChapterExport/);
  assert.match(source, /buildProjectBundle/);
  assert.match(source, /event\.key\.toLowerCase\(\) === "k"/);
  assert.doesNotMatch(source, /window\.(prompt|confirm|alert)\(/);
});

test("the dashboard follows the app's theme, and its previews do too", async () => {
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  const css = await read("../src/features/workspace/postgres-workspace-dashboard.css");
  assert.match(header, /<PostgresWorkspaceDashboard\s[\s\S]*?activeChapterId=\{activeCloudDiagramId\}\s+isDark=\{Boolean\(isDarkTheme\)\}/s);
  assert.match(css, /\.pgw-root\.is-dark \{/);
  assert.match(await read("../src/features/workspace/filePreview.js"), /exportWithDarkMode: dark/);
});

test("a moved file is followed by the tabs that have it open", async () => {
  assert.match(await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx"), /new CustomEvent\("sketchizi:cloud-file-moved", \{ detail: \{ diagramId: chapter\.id, projectId: target\.id \} \}\)/);
  assert.match(await read("../src/hooks/useWorkspaceTabs.js"), /addEventListener\("sketchizi:cloud-file-moved", onMoved\)/);
});

test("sidebar divider is a keyboard- and pointer-resizable separator persisted in localStorage", async () => {
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  const css = await read("../src/features/workspace/postgres-workspace-dashboard.css");
  assert.match(source, /role="separator"/);
  assert.match(source, /sketchizi\.pgWorkspace\.sidebarWidth\.v1/);
  assert.match(source, /className="pgw-divider-toggle"/);
  assert.match(css, /\.pgw-divider \{[^}]*cursor: col-resize/);
  assert.match(css, /grid-template-columns: var\(--pgw-sidebar-w, 232px\) 1px minmax\(0, 1fr\)/);
});

test("dashboard open state unmounts the canvas primary dock", async () => {
  const canvas = await read("../src/components/app/SketchiziCanvas.jsx");
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  assert.match(canvas, /!hudSuppressed && !dashboardOpen && <PrimaryDock/);
  assert.match(source, /setDashboardOpen\(true\)/);
});

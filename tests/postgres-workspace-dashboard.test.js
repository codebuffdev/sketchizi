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

test("dashboard exposes the specified controls and export formats", async () => {
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  for (const text of ["Back to Canvas", "Jump to chapter or project across Postgres...", "Download project", "+ New chapter", "Rename workspace project", "Synced Volume", "Local Docker Vol", "Last Sync", "Project Size"]) {
    assert.ok(source.includes(text), `missing: ${text}`);
  }
  assert.match(source, /Loaded \$\{formatChapterLabel\(chapter\.chapterNumber\)\} · "\$\{title\}"/);
  assert.match(source, /buildChapterExport/);
  assert.match(source, /buildProjectBundle/);
  assert.match(source, /Escape/);
  assert.doesNotMatch(source, /window\.(prompt|confirm|alert)\(/);
});

test("dashboard header keeps only Back to Canvas and the connection indicator", async () => {
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  assert.doesNotMatch(source, /Dashboard · Open/);
  assert.doesNotMatch(source, />DB Files</);
  assert.doesNotMatch(source, /pgw-toggle|pgw-mode/);
  assert.match(source, /Back to Canvas/);
  assert.match(source, /Dev - Postgres\{portLabel\}/);
});

test("sidebar divider is a keyboard- and pointer-resizable separator persisted in localStorage", async () => {
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  const css = await read("../src/features/workspace/postgres-workspace-dashboard.css");
  assert.match(source, /SIDEBAR_MIN = 210/);
  assert.match(source, /SIDEBAR_MAX = 420/);
  assert.match(source, /SIDEBAR_DEFAULT = 260/);
  assert.match(source, /role="separator"/);
  assert.match(source, /sketchizi\.pgWorkspace\.sidebarWidth\.v1/);
  assert.match(source, /className="pgw-divider-toggle"/);
  assert.match(css, /\.pgw-divider \{[^}]*cursor: col-resize/);
  assert.match(css, /rgba\(16,185,129,\.4\)/);
  assert.match(css, /grid-template-columns: var\(--pgw-sidebar-w, 260px\) 1px minmax\(0, 1fr\)/);
});

test("dashboard open state unmounts the canvas primary dock", async () => {
  const canvas = await read("../src/components/app/SketchiziCanvas.jsx");
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  assert.match(canvas, /!hudSuppressed && !dashboardOpen && <PrimaryDock/);
  assert.match(source, /setDashboardOpen\(true\)/);
});

test("toolbar controls share a 38px height, 8px radius and no-wrap geometry", async () => {
  const css = await read("../src/features/workspace/postgres-workspace-dashboard.css");
  const source = await read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  assert.match(css, /\.pgw-search \{[^}]*height: 38px;[^}]*border-radius: 8px;[^}]*border: 1px solid #1F242D;[^}]*background: #12151A/);
  assert.match(css, /\.pgw-segmented \{[^}]*height: 38px;[^}]*padding: 3px;[^}]*border-radius: 8px/);
  assert.match(css, /\.pgw-toolbar \.pgw-btn \{[^}]*height: 38px;[^}]*border-radius: 8px;[^}]*white-space: nowrap/);
  assert.match(css, /\.pgw-toolbar \.pgw-btn\.is-primary \{[^}]*#102A22[^}]*#1E5241[^}]*#34D399/);
  assert.match(css, /\.pgw-toolbar-divider \{[^}]*width: 1px;[^}]*height: 20px/);
  assert.match(source, /className="pgw-kbd"/);
  assert.match(source, /event\.key\.toLowerCase\(\) === "k"/);
});

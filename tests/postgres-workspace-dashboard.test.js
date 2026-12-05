import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("DB Files popover opens the in-app dashboard only in Custom Postgres mode", async () => {
  const header = await read("../src/components/app/DesktopAppHeader.jsx");
  assert.match(header, /import PostgresWorkspaceDashboard from/);
  assert.match(header, /onOpenFullWorkspace=\{isCustomPostgres \? \(\) => setIsPostgresDashboardOpen\(true\) : onOpenFullWorkspace\}/);
  assert.match(header, /\{isCustomPostgres && \(\s*<PostgresWorkspaceDashboard/);
  assert.match(header, /onOpenChapter=\{\(project, chapter\) => \{ setIsPostgresDashboardOpen\(false\); return onOpenWorkspaceDiagram/);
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

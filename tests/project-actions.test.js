import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PROJECT_NAME_MAX, cleanProjectName, isProjectNameTaken, projectDeleteSummary, describeProjectLoadError, runLimited } from "../src/features/workspace/projectActions.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("project names keep capitals, spaces and other scripts; only whitespace and length are tidied", () => {
  assert.equal(cleanProjectName("  My   Project 2 "), "My Project 2");
  assert.equal(cleanProjectName("प्रोजेक्ट"), "प्रोजेक्ट");
  assert.equal(cleanProjectName("x".repeat(500)).length, PROJECT_NAME_MAX);
  assert.equal(cleanProjectName(null), "");
});

test("a duplicate name is found regardless of case, but not against the project itself", () => {
  const projects = [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" }];
  assert.equal(isProjectNameTaken(projects, " alpha "), true);
  assert.equal(isProjectNameTaken(projects, "ALPHA", "a"), false);
});

test("the delete confirmation says what is lost, also when the count is unknown", () => {
  assert.match(projectDeleteSummary({ count: 3 }), /all 3 files in it/);
  assert.match(projectDeleteSummary({ count: 1 }), /the 1 file in it/);
  assert.match(projectDeleteSummary({ count: null }), /all the files in it/);
  assert.match(projectDeleteSummary({ count: 0 }), /no files/);
  assert.match(projectDeleteSummary({ count: 2, hasOpenChapter: true }), /open now/);
});

test("load errors are readable and lists load a few at a time", async () => {
  assert.match(describeProjectLoadError({ code: "workspace_timeout" }), /too long/);
  assert.match(describeProjectLoadError({ status: 503 }), /temporarily unavailable/);
  let running = 0; let peak = 0; const seen = [];
  await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    running += 1; peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running -= 1; seen.push(n);
  });
  assert.equal(peak, 3);
  assert.equal(seen.length, 7);
});

test("a project whose files fail to load says so instead of looking empty, and slow lists get time to finish", () => {
  const dashboard = read("../src/features/workspace/PostgresWorkspaceDashboard.jsx");
  assert.match(dashboard, /Try again/);
  assert.match(dashboard, /describeProjectLoadError/);
  assert.match(read("../src/features/workspace/workspaceClient.js"), /PROJECT_FILES_TIMEOUT_MS = 50000/);
});

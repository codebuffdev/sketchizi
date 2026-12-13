import test from "node:test";
import assert from "node:assert/strict";
import {
  CHAPTER_EXPORT_TYPE, PROJECT_BUNDLE_EXPORT_TYPE, buildChapterExport, buildProjectBundle, countNodes, formatRelativeTime,
  latestActivity, projectBundleFilename, searchWorkspace, sidecarPortLabel,
} from "../src/features/workspace/workspaceExport.js";

const doc = { elements: [{ id: "a", type: "rectangle" }, { id: "b", type: "text", containerId: "a" }, { id: "c", type: "arrow" }, { id: "d", type: "ellipse", isDeleted: true }, { id: "e", type: "text" }], appState: {}, files: {} };
const project = { id: "p1", name: "sketchizi-developmentway", description: "dev" };
const chapter = { id: "c1", name: "day-01", chapterNumber: 1, chapterStatus: "active" };

test("countNodes skips connectors, bound labels and deleted elements", () => {
  assert.equal(countNodes(doc), 2);
  assert.equal(countNodes(null), 0);
});

test("chapter export wraps the document with project and chapter context", () => {
  const out = buildChapterExport({ project, chapter, document: doc, exportedAt: "2026-12-05T00:00:00Z" });
  assert.equal(out.type, CHAPTER_EXPORT_TYPE);
  assert.equal(out.project.id, "p1");
  assert.equal(out.chapter.chapterNumber, 1);
  assert.equal(out.document.elements.length, 5);
  assert.equal(out.document.name, "day-01");
});

test("project bundle keeps sequence order and counts chapters", () => {
  const entries = [{ chapter, document: doc }, { chapter: { id: "c2", name: "day-02" }, document: { elements: [] } }];
  const out = buildProjectBundle({ project, entries, exportedAt: "x" });
  assert.equal(out.type, PROJECT_BUNDLE_EXPORT_TYPE);
  assert.equal(out.chapterCount, 2);
  assert.deepEqual(out.chapters.map((c) => c.chapterNumber), [1, 2]);
  assert.equal(projectBundleFilename("sketchizi-developmentway"), "sketchizi-developmentway-workspace.sketchizi.json");
});

test("relative time and latest activity", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  assert.equal(formatRelativeTime("2026-12-05T11:59:50Z", now), "Just now");
  assert.equal(formatRelativeTime("2026-12-05T11:30:00Z", now), "30 min ago");
  assert.equal(formatRelativeTime("2026-12-05T09:00:00Z", now), "3 h ago");
  assert.equal(formatRelativeTime("2026-12-03T12:00:00Z", now), "2 d ago");
  assert.equal(formatRelativeTime("", now), "—");
  assert.equal(latestActivity([{ updatedAt: "2026-12-01T00:00:00Z" }, { updatedAt: "2026-12-04T00:00:00Z" }, {}]), "2026-12-04T00:00:00.000Z");
  assert.equal(latestActivity([]), "");
});

test("global search matches chapter, project and CH label across projects", () => {
  const byProject = { p1: [chapter, { id: "c2", name: "deploy", chapterNumber: 2 }], p2: [{ id: "c3", name: "other", chapterNumber: 1 }] };
  const projects = [project, { id: "p2", name: "side" }];
  assert.deepEqual(searchWorkspace(projects, byProject, "deploy").map((h) => h.chapter.id), ["c2"]);
  assert.deepEqual(searchWorkspace(projects, byProject, "side").map((h) => h.chapter.id), ["c3"]);
  assert.deepEqual(searchWorkspace(projects, byProject, "ch 02").map((h) => h.chapter.id), ["c2"]);
  assert.deepEqual(searchWorkspace(projects, byProject, "  "), []);
});

test("sidecar port label", () => {
  assert.equal(sidecarPortLabel("http://localhost:8090"), ":8090");
  assert.equal(sidecarPortLabel(""), "");
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildTabNotionContent } from "../src/features/notion/notionTabContent.js";
import { buildSnapshotMarkdown } from "../src/features/notion/notionSnapshot.js";

const tab = (elements, extra = {}) => ({ id: "t1", name: "My board", snapshot: { elements }, ...extra });
const rect = { id: "r1", type: "rectangle", x: 0, y: 0, width: 10, height: 10 };
const frame = (id, name, customData) => ({ id, type: "frame", name, x: 0, y: 0, width: 100, height: 100, customData });

test("a canvas is one selected picture", () => {
  const { markdown, candidates } = buildTabNotionContent(tab([rect]), "canvas");
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].defaultSelected, true);
  assert.equal(markdown, "```sketchizi-canvas\nembed-1\n```");
  assert.equal(buildSnapshotMarkdown(markdown), markdown);
});

test("pages and frames publish one picture each, in order", async () => {
  const pages = [frame("b", "Second", { sketchiziPage: true, pageOrder: 1 }), frame("a", "First", { sketchiziPage: true, pageOrder: 0 }), rect];
  const calls = [];
  const out = buildTabNotionContent(tab(pages), "pages", { renderSvg: async (_tab, part) => { calls.push(part); return "<svg/>"; } });
  assert.deepEqual(out.candidates.map((c) => c.name), ["First", "Second"]);
  assert.match(out.markdown, /## First[\s\S]*## Second/);
  await out.candidates[0].render();
  assert.deepEqual(calls, ["a"]);
  const frames = buildTabNotionContent(tab([frame("f", "Intro", { frameOrder: 0 })]), "frames");
  assert.deepEqual(frames.candidates.map((c) => c.name), ["Intro"]);
});

test("a thinking board is published as text", () => {
  const board = { title: "Ideas", clusters: [], cards: [{ id: "c", type: "note", title: "Try this", body: "", tags: [] }] };
  const out = buildTabNotionContent({ id: "t", thinkingBoard: board }, "thinking");
  assert.match(out.markdown, /Try this/);
  assert.deepEqual(out.candidates, []);
});

test("an empty canvas has nothing to publish", () => {
  assert.deepEqual(buildTabNotionContent(tab([]), "canvas"), { markdown: "", candidates: [], notes: [] });
});

test("canvas notes are read top to bottom, then left to right, without repeats, for the Page blocks format", async () => {
  const { canvasNotes, notesToMarkdown } = await import("../src/features/notion/notionTabContent.js");
  const els = [
    { id: "b", type: "text", text: "Launch timeline", x: 300, y: 400 },
    { id: "a", type: "text", text: "User persona", x: 0, y: 100 },
    { id: "box", type: "rectangle", x: 200, y: 90 },
    { id: "c", type: "text", text: "Core MVP\nfeatures", containerId: "box", x: 210, y: 120 },
    { id: "d", type: "text", text: "user persona", x: 0, y: 600 },
    { id: "e", type: "text", text: "gone", x: 0, y: 0, isDeleted: true },
  ];
  assert.deepEqual(canvasNotes(els), ["User persona", "Core MVP\nfeatures", "Launch timeline"]);
  assert.equal(notesToMarkdown(["One", "Two\nlines"]), "- One\n- Two\n  lines");
  assert.equal(notesToMarkdown([]), "");
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("opening a workspace diagram persists its last-opened timestamp before navigation", async () => {
  const tabs = await read("../src/hooks/useWorkspaceTabs.js");
  assert.match(tabs, /workspaceClient\.updateDiagram\(diagram\.id, \{ lastOpenedAt: usedAt \}\)/);
  assert.match(tabs, /workspaceClient\.updateDiagram\(diagram\.id[\s\S]*window\.location\.assign\(buildChapterEditorUrl/);
});

test("duplicate-name normalization collapses repeated whitespace and case", async () => {
  const source = await read("../src/features/workspace/diagramNames.js");
  assert.match(source, /replace\(\/\\s\+\/g, " "\)/);
  assert.match(source, /toLocaleLowerCase/);
});

test("grammar suggestions are actionable and do not rewrite text automatically", async () => {
  const card = await read("../src/features/writing/WritingCheck.jsx");
  assert.match(card, /onClick=\{\(\) => fixIt\(issue, fix\)\}/);
  assert.match(card, />Ignore</);
  const fix = await read("../src/features/writing/fieldText.js");
  assert.match(fix, /execCommand\("insertText", false, fix\.text\)/, "as if typed: saved by the editor, taken back by Undo");
});

test("the grammar card keeps the caret in the editor", async () => {
  const card = await read("../src/features/writing/WritingCheck.jsx");
  assert.match(card, /const keepCaret = \(event\) => event\.preventDefault\(\)/);
  assert.match(card, /onMouseDown=\{keepCaret\} onPointerDown=\{keepCaret\}/);
  assert.match(card, /issue\.field\.isConnected/);
});

test("choosing a grammar fix does not count as a click outside a Markdown box", async () => {
  const box = await read("../src/components/app/MarkdownBoxEditor.jsx");
  assert.match(box, /closest\("\.sk-writing-card, \.sk-ai-check"\)\) return;[^\n]*\n\s*if \(rootRef\.current && !rootRef\.current\.contains\(event\.target\)\) commit\(\);/);
});

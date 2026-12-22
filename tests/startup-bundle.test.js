import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { replaceMermaidImport } from "../scripts/vite-lazy-mermaid-plugin.mjs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const app = read("../src/App.jsx");

test("workspace tabs and community pages load on demand behind a Suspense boundary", () => {
  for (const [name, path] of [["ThinkingBoard", "thinking/ThinkingBoard"], ["MarkdownTab", "markdown/MarkdownTab"], ["TaskManager", "tasks/TaskManager"]]) {
    assert.ok(app.includes(`const ${name} = lazy(() => import("./features/${path}.jsx"));`), name);
    assert.doesNotMatch(app, new RegExp(`import ${name} from`), name);
  }
  assert.match(app, /<Suspense fallback=\{<div className=\{`tb-root [^\n]*\n\s*\{isThinkingTabActive/);
  assert.match(app, /<Suspense fallback=\{<div className=\{`mdt-root [^\n]*\n\s*\{isMarkdownTabActive/);
  assert.match(app, /<Suspense fallback=\{<div className=\{`tm-root [^\n]*\n\s*<TaskManager/);
  assert.match(read("../src/main.jsx"), /const CommunityApp = React\.lazy\(/);
});

test("the tabs' stylesheets stay in the main sheet, before the final responsive layer", () => {
  const last = app.indexOf('import "./styles/responsive-fluid.css"');
  for (const css of ["thinking/BrainDumpPanel", "thinking/mindmap/MindMapLayer", "thinking/thinking", "thinking/thinking-frameworks", "thinking/sketch-layer", "markdown/markdown-tab", "tasks/tasks"]) {
    const at = app.indexOf(`import "./features/${css}.css"`);
    assert.ok(at > -1 && at < last, css);
  }
});

test("Excalidraw's static Mermaid import is made lazy, and a changed bundle fails loudly", () => {
  assert.equal(replaceMermaidImport('a;import{p as X}from"@excalidraw/mermaid-to-excalidraw";b'), 'a;import{p as X}from"/src/mermaidLazy.js";b');
  assert.throws(() => replaceMermaidImport("no import"), /exactly one static/);
  const installed = new URL("../node_modules/@excalidraw/excalidraw/dist/prod/index.js", import.meta.url);
  if (existsSync(installed)) assert.doesNotThrow(() => replaceMermaidImport(readFileSync(installed, "utf8")));
});

test("alignment guides keep their DOM nodes while the guide moves", () => {
  const guides = read("../src/components/app/AlignmentGuides.jsx");
  assert.doesNotMatch(guides, /key=\{[^}]*screenPosition/);
});

test("the rich text editor ignores a focus request that arrives after it closed", () => {
  assert.match(read("../src/features/canvas/richText/richEditor.js"), /textarea\.focus = \(options\) => \{\s*const session = s;\s*if \(session\?\.ce !== ce\) return;/);
});

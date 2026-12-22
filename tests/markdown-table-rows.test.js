import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("table rows show numbers that are never part of the document", () => {
  const jsx = read("../src/features/markdown/MarkdownTab.jsx");
  const css = read("../src/features/markdown/markdown-tab.css");
  assert.match(jsx, /className="mdb-rownum" data-row=\{label\} aria-hidden(?:="true")? contentEditable=\{false\}/);
  assert.match(css, /\.mdb-rownum::before[\s\S]{0,200}content: attr\(data-row\)/);
});

test("the Notion preview shows the note the backend writes", () => {
  assert.match(read("../src/features/notion/NotionPublishPreview.jsx"),
    /Published from Sketchizi<\/strong><br \/>Future updates from Sketchizi will replace the content in this section\. Notes you add above or below it are kept\./);
});

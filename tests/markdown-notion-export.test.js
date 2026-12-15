import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { markdownToNotion } from "../src/features/markdown/notionExport.js";

const md = (src) => markdownToNotion(src).markdown;

test("headings, paragraphs and dividers become plain Markdown blocks; h4-h6 clamp to h3", () => {
  assert.equal(md("# One\n\ntext\n\n#### Deep\n\n---\n"), "# One\n\ntext\n\n### Deep\n\n---\n");
});

test("colour, highlight, font and underline runs are dropped but the words stay; real formatting stays", () => {
  const out = md('<span data-tc="pink">The biggest</span> **bold** *it* ~~gone~~ <u>under</u> `code` [site](https://a.dev)');
  assert.equal(out, "The biggest **bold** *it* ~~gone~~ under `code` [site](https://a.dev)\n");
  assert.ok(!/<span|data-tc|<u>/.test(out));
});

test("link anchors never leak into the page", () => {
  assert.equal(md("<!-- ^ab12 -->\n## Title\n\nbody"), "## Title\n\nbody\n");
});

test("lists: nesting, numbering restarts, to-dos", () => {
  const out = md("- a\n  - b\n    - c\n- d\n\n1. x\n   1. y\n   2. z\n2. w\n\n- [ ] todo\n- [x] done");
  assert.equal(out, [
    "- a\n    - b\n        - c\n- d",
    "1. x\n    1. y\n    2. z\n2. w",
    "- [ ] todo\n- [x] done",
  ].join("\n\n") + "\n");
});

test("code keeps its language; mermaid stays mermaid; backtick fences are not broken", () => {
  assert.equal(md("```js\nlet a = 1;\n```"), "```js\nlet a = 1;\n```\n");
  assert.equal(md("```mermaid\ngraph TD\nA-->B\n```"), "```mermaid\ngraph TD\nA-->B\n```\n");
  assert.match(md("~~~md\n```inner```\n~~~"), /^~~~md\n```inner```\n~~~\n$/);
});

test("tables keep header, alignment and escape pipes", () => {
  const out = md("| a | b |\n|:---|---:|\n| 1 | x \\| y |");
  assert.equal(out, "| a | b |\n| :--- | ---: |\n| 1 | x \\| y |\n");
});

test("quotes and callouts", () => {
  assert.equal(md("> hello\n> world"), "> hello\n> world\n");
  assert.equal(md("> [!NOTE]\n> careful"), "> [!NOTE]\n> careful\n");
});

test("literal Markdown characters in plain text are escaped so Notion shows them as typed", () => {
  assert.equal(md("snake\\_case and 2 \\* 3"), "snake\\_case and 2 \\* 3\n");
});

test("embedded pictures become a placeholder and are counted; linked pictures survive", () => {
  const res = markdownToNotion("![cat](data:image/png;base64,AAAA)\n\n![web](https://x.dev/a.png)");
  assert.equal(res.skippedImages, 1);
  assert.equal(res.markdown, "[Image: cat]\n\n![web](https://x.dev/a.png)\n");
});

test("empty page gives an empty string", () => {
  assert.deepEqual(markdownToNotion(""), { markdown: "", skippedImages: 0 });
});

test("the Notion button is wired in the Markdown tab next to HTML", () => {
  const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  assert.match(src, /import \{ markdownToNotion \} from "\.\/notionExport\.js"/);
  assert.match(src, /data-testid="markdown-export-notion"[^>]*onClick=\{copyForNotion\}/);
  assert.ok(src.indexOf('title="Export as HTML"') < src.indexOf('data-testid="markdown-export-notion"'));
});

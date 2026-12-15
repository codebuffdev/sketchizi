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

test("the Notion button is wired in the Markdown tab next to HTML and opens Write in Notion", () => {
  const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  assert.match(src, /import \{ markdownToNotion, markdownToNotionHtml \} from "\.\/notionExport\.js"/);
  // Direct publishing is the primary action; the clipboard copy is only offered inside the dialog as a fallback.
  assert.match(src, /data-testid="markdown-export-notion"[^>]*onClick=\{\(\) => setNotionDialog\(\{ resume: null \}\)\}[^>]*aria-label="Write in Notion"/);
  assert.doesNotMatch(src, /data-testid="markdown-export-notion"[^>]*onClick=\{copyForNotion\}/);
  assert.match(src, /onCopyFallback=\{copyForNotion\}/);
  assert.ok(src.indexOf('title="Export as HTML"') < src.indexOf('data-testid="markdown-export-notion"'));
});

/* ---------- rich HTML flavour: one paste carries pictures too ---------- */
import { markdownToNotionHtml } from "../src/features/markdown/notionExport.js";

test("html flavour: headings, nested lists, to-dos, code, tables, formatting", () => {
  const { html } = markdownToNotionHtml("# T\n\n- a\n  - b\n- [x] c\n\n1. x\n\n```js\nlet a = 1 < 2;\n```\n\n| h | i |\n|---|---|\n| 1 | **2** |\n\n<span data-tc=\"pink\">hi</span> ~~old~~");
  assert.match(html, /<h1>T<\/h1>/);
  assert.match(html, /<ul><li>a<ul><li>b<\/li><\/ul><\/li><li><input type="checkbox" checked> c<\/li><\/ul>/);
  assert.match(html, /<ol><li>x<\/li><\/ol>/);
  assert.match(html, /<pre><code class="language-js">let a = 1 &lt; 2;<\/code><\/pre>/);
  assert.match(html, /<table><thead><tr><th>h<\/th><th>i<\/th><\/tr><\/thead><tbody><tr><td>1<\/td><td><strong>2<\/strong><\/td><\/tr><\/tbody><\/table>/);
  assert.match(html, /<p>hi <s>old<\/s><\/p>/);
  assert.ok(!/data-tc|<span/.test(html));
});

test("html flavour: embedded pictures stay as real images (no placeholder, no file)", () => {
  const { html, images } = markdownToNotionHtml("![cat](data:image/png;base64,AAAA)");
  assert.equal(images, 1);
  assert.match(html, /<img src="data:image\/png;base64,AAAA" alt="cat">/);
});

test("html flavour: diagram embeds become PNG images when a png is supplied, else a short note", () => {
  const code = "sketchizi://tab/t1";
  const src = "```sketchizi-diagram\n" + code + "\n```";
  const withPng = markdownToNotionHtml(src, { pictures: new Map([[code, { svg: "<svg/>", name: "Flow" }]]), pngs: new Map([[code, "data:image/png;base64,QQ=="]]) });
  assert.equal(withPng.diagramsEmbedded, 1);
  assert.match(withPng.html, /<img src="data:image\/png;base64,QQ==" alt="Flow">/);
  const without = markdownToNotionHtml(src);
  assert.equal(without.diagramsMissing, 1);
  assert.match(without.html, /picture unavailable/);
  assert.ok(!/sketchizi:\/\//.test(without.html));
});

test("Copy for Notion is a single clipboard write (html + text) and never downloads files", () => {
  const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  const fn = src.slice(src.indexOf("const copyForNotion = async"), src.indexOf("const items = slash"));
  assert.ok(fn.includes("new ClipboardItem(") && fn.indexOf('"text/html"') < fn.indexOf('"text/plain"'));
  assert.ok(!/downloadBlob|downloadText|svgToPngBlob|\.png`/.test(fn));
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { markdownPreviewRows, markdownWordsLabel } from "../src/features/workspace/markdownChapterPreview.js";
import { readMarkdownText } from "../src/features/workspace/cloudTabMode.js";
import { STARTER_MARKDOWN } from "../src/features/markdown/markdownDocModel.js";
import { countNodes } from "../src/features/workspace/workspaceExport.js";

const mdDocument = (text) => ({ elements: [], appState: {}, files: {}, extensions: { sketchiziWorkspace: { tabMode: "markdown", markdownDoc: { text } } } });

test("a saved Markdown chapter has no canvas nodes, but its text is readable from the document", () => {
  const doc = mdDocument("# Hello\n\nbody");
  assert.equal(countNodes(doc), 0); // this is why the card said "0 nodes" / "Empty canvas"
  assert.equal(readMarkdownText(doc), "# Hello\n\nbody");
  assert.equal(readMarkdownText(mdDocument("")), "");
});

test("a canvas chapter is not mistaken for a Markdown page", () => {
  assert.equal(readMarkdownText({ elements: [{ id: "a", type: "rectangle" }], extensions: {} }), null);
  assert.equal(readMarkdownText({ elements: [] }), null);
  assert.equal(readMarkdownText(null), null);
});

test("the preview rows follow the page from the top", () => {
  const rows = markdownPreviewRows(STARTER_MARKDOWN);
  assert.deepEqual(rows[0], { kind: "heading", level: 1, text: "Welcome to Markdown" });
  assert.equal(rows[1].kind, "text");
  assert.equal(rows[2].kind, "heading");
  assert.deepEqual(rows.filter((r) => r.kind === "item").map((r) => r.checked), [true, true, false]);
  assert.ok(rows.length <= 8);
});

test("inline marks are stripped, long lines are clipped, quotes and code are labelled", () => {
  const [bold] = markdownPreviewRows("**bold** and `code` and [a link](https://x.y)");
  assert.equal(bold.text, "bold and code and a link");
  assert.ok(markdownPreviewRows("x".repeat(500))[0].text.length <= 90);
  const quote = markdownPreviewRows("> wise words")[0];
  assert.equal(quote.text, "wise words");
  assert.equal(quote.quote, true);
  assert.deepEqual(markdownPreviewRows("```js\nconst a = 1;\n```")[0], { kind: "code", text: "const a = 1;" });
  assert.equal(markdownPreviewRows("| a | b |\n| - | - |\n| 1 | 2 |")[0].kind, "table");
});

test("an empty page gives no rows; the footer counts words", () => {
  assert.deepEqual(markdownPreviewRows(""), []);
  assert.deepEqual(markdownPreviewRows("\n\n  \n"), []);
  assert.equal(markdownWordsLabel(""), "0 words");
  assert.equal(markdownWordsLabel("one"), "1 word");
  assert.equal(markdownWordsLabel("one two three"), "3 words");
});

test("the dashboard card draws Markdown chapters as a page and counts words, not nodes", async () => {
  const src = await readFile(new URL("../src/features/workspace/PostgresWorkspaceDashboard.jsx", import.meta.url), "utf8");
  assert.match(src, /markdownText !== null \? <MiniPage text=\{markdownText\} \/> : <MiniCanvas/);
  assert.match(src, /markdownText !== null \? markdownWordsLabel\(markdownText\)/);
});

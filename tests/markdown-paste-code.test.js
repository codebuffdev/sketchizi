import test from "node:test";
import assert from "node:assert/strict";
import { detectPastedCode, fenceCode, inlineCodeHtml } from "../src/features/markdown/pasteCode.js";
import { blocksFromMarkdown } from "../src/features/markdown/markdownBlocksModel.js";

const js = "function add(a, b) {\n  return a + b;\n}\nconsole.log(add(1, 2));";

test("unfenced multi-line code is detected, prose and Markdown are not", () => {
  assert.deepEqual(detectPastedCode({ text: js }), { multiline: true, lang: "" });
  assert.equal(detectPastedCode({ text: "Ai that simulate human like intelligence.\nThere are few tasks which need people." }), null);
  assert.equal(detectPastedCode({ text: "# Title\n- one\n- two" }), null);
  assert.equal(detectPastedCode({ text: "```js\nlet a = 1;\n```" }), null, "already fenced");
  assert.equal(detectPastedCode({ text: "npm install" }), null, "one plain line is ambiguous");
});

test("a code editor or <pre> on the clipboard marks it as code, with the language", () => {
  assert.deepEqual(detectPastedCode({ text: "x = 1\ny = 2", vscode: '{"mode":"python"}' }), { multiline: true, lang: "python" });
  assert.deepEqual(detectPastedCode({ text: "npm run dev", vscode: '{"mode":"shellscript"}' }), { multiline: false, lang: "shellscript" });
  assert.deepEqual(detectPastedCode({ text: "a\nb", html: "<pre>a\nb</pre>" }), { multiline: true, lang: "" });
  assert.equal(detectPastedCode({ text: "Plain notes", vscode: '{"mode":"markdown"}' }), null);
});

test("pasted code becomes a code block, which carries no font run", () => {
  const blocks = blocksFromMarkdown(fenceCode(js, "javascript"));
  assert.equal(blocks[0].type, "code"); // a blank paragraph follows for the caret
  assert.equal(blocks.filter((b) => b.type === "code").length, 1);
  assert.equal(blocks[0].lang, "javascript");
  assert.ok(!/data-ff/.test(JSON.stringify(blocks)));
});

test("single-line code is inserted as escaped inline code", () => {
  assert.equal(inlineCodeHtml("a < b && c"), "<code spellcheck=\"false\">a &lt; b &amp;&amp; c</code>");
});

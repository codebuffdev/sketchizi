import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  closeBracket, cleanFileName, enterWithIndent, indentLines, indentUnit, languageForFileName, selectLineThenBlock,
} from "../src/features/markdown/codeEditing.js";
import { blocksFromMarkdown, blocksToMarkdown } from "../src/features/markdown/markdownBlocksModel.js";
import { parseFenceInfo } from "../src/features/markdown/markdownDocModel.js";

// "|" marks the caret in these examples.
const at = (text) => ({ value: text.replace("|", ""), pos: text.indexOf("|") });
const show = (r) => r.value.slice(0, r.start) + "|" + r.value.slice(r.end);

test("Enter keeps the indentation of the line", () => {
  const { value, pos } = at("class A {\n    long t = now();|\n}");
  assert.equal(show(enterWithIndent(value, pos, pos)), "class A {\n    long t = now();\n    |\n}");
});

test("Enter after an opening bracket goes one level deeper, and splits a bracket pair", () => {
  let { value, pos } = at("  if (windowStart == null){|");
  assert.equal(show(enterWithIndent(value, pos, pos, "  ")), "  if (windowStart == null){\n    |");
  ({ value, pos } = at("  public boolean allow(String userId){|}"));
  assert.equal(show(enterWithIndent(value, pos, pos, "  ")), "  public boolean allow(String userId){\n    |\n  }");
  ({ value, pos } = at("def f():|"));
  assert.equal(show(enterWithIndent(value, pos, pos, "    ")), "def f():\n    |");
});

test("the indent unit follows the block: two spaces, four spaces or tabs", () => {
  assert.equal(indentUnit("a\n  b"), "  ");
  assert.equal(indentUnit("a\n    b\n        c"), "    ");
  assert.equal(indentUnit("a\n\tb"), "\t");
  assert.equal(indentUnit(""), "  ");
});

test("a closing bracket on an empty indented line steps back one level", () => {
  const { value, pos } = at("  if (x) {\n    y();\n    |");
  assert.equal(show(closeBracket(value, pos, pos, "}", "  ")), "  if (x) {\n    y();\n  }|");
  assert.equal(closeBracket("a = b|".replace("|", ""), 5, 5, "}"), null, "not on a line with text");
});

test("Tab and Shift+Tab indent or outdent every selected line", () => {
  const value = "a();\nb();\n\nc();";
  const indented = indentLines(value, 0, value.length, false, "  ");
  assert.equal(indented.value, "  a();\n  b();\n\n  c();", "empty lines stay empty");
  const outdented = indentLines(indented.value, 0, indented.value.length, true, "  ");
  assert.equal(outdented.value, value);
  assert.equal(indentLines("    x", 4, 4, true, "  ").value, "  x", "Shift+Tab on one line outdents it");
});

test("Ctrl+A selects the current line first, then the whole block", () => {
  const code = "class A {\n    int count = requestCounts.get(userId);\n}";
  const caret = code.indexOf("count");
  const first = selectLineThenBlock(code, caret, caret);
  assert.equal(first.scope, "line");
  assert.equal(code.slice(first.start, first.end), "int count = requestCounts.get(userId);", "without the indentation");
  const second = selectLineThenBlock(code, first.start, first.end);
  assert.equal(second.scope, "block");
  assert.deepEqual([second.start, second.end], [0, code.length]);
  assert.equal(selectLineThenBlock("a\n\nb", 2, 2).scope, "block", "an empty line selects the whole block at once");
});

test("a file name is stored on the fence line and read back", () => {
  const md = '```java title="Test.java"\nclass Test {}\n```';
  const [block] = blocksFromMarkdown(md);
  assert.equal(block.lang, "java");
  assert.equal(block.title, "Test.java");
  assert.equal(blocksToMarkdown([block]).trimEnd(), md);
  assert.equal(blocksToMarkdown(blocksFromMarkdown("```\nx\n```")).trimEnd(), "```\nx\n```", "no name, nothing added");
  assert.deepEqual(parseFenceInfo('title="index.html"', ""), { lang: "", title: "index.html" }, "a name with no language");
  assert.deepEqual(parseFenceInfo("js", " filename=app.js"), { lang: "js", title: "app.js" });
  const [named] = blocksFromMarkdown('``` title="index.html"\n<p/>\n```');
  assert.equal(blocksToMarkdown([named]).trimEnd(), '``` title="index.html"\n<p/>\n```');
});

test("a file name suggests the language, and is kept safe on the fence line", () => {
  assert.equal(languageForFileName("Test.java"), "java");
  assert.equal(languageForFileName("index.html"), "html");
  assert.equal(languageForFileName("Dockerfile"), "dockerfile");
  assert.equal(languageForFileName("notes"), "");
  assert.equal(cleanFileName('bad"name`\nx.js'), "badnamex.js");
});

test("the code block wires the keys and shows the file name field", () => {
  const tab = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  assert.match(tab, /enterWithIndent\(area\.value, area\.selectionStart, area\.selectionEnd\)/);
  assert.match(tab, /selectLineThenBlock\(area\.value, area\.selectionStart, area\.selectionEnd\)/);
  assert.match(tab, /className="mdb-filename" value=\{block\.title \|\| ""\} placeholder="File name"/);
});

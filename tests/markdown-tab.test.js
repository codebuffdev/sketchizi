import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  STARTER_MARKDOWN, continueListOnEnter, createMarkdownDoc, documentStats, extractOutline, insertLink, markdownFileName,
  normalizeMarkdownDoc, parseInlineNodes, parseMarkdownBlocks, sanitizeUrl, setHeadingLevel, toggleLinePrefix, toggleTaskAtLine, wrapSelection,
} from "../src/features/markdown/markdownDocModel.js";
import {
  MARKDOWN_TAB_MODE, isMarkdownTab, resolveCloudTabMode, tabPatchForMode, withTabModeExtension,
} from "../src/features/workspace/cloudTabMode.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("parser keeps source lines and recognises every block type", () => {
  const blocks = parseMarkdownBlocks(STARTER_MARKDOWN);
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "paragraph", "heading", "list", "quote", "table", "code"]);
  assert.equal(blocks[0].line, 0);
  const list = blocks.find((b) => b.type === "list");
  assert.deepEqual(list.items.map((i) => i.checked), [true, true, false]);
  assert.equal(blocks.find((b) => b.type === "table").align[1], "center");
});

test("headings inside fenced code are not outline entries, and ids are unique", () => {
  const text = "# A\n\n```\n# not a heading\n```\n\n## Same\n\n## Same\n";
  const outline = extractOutline(text);
  assert.deepEqual(outline.map((h) => h.id), ["a", "same", "same-1"]);
});

test("setext headings and nested block quotes", () => {
  const [h, q] = parseMarkdownBlocks("Title\n=====\n\n> outer\n> > inner");
  assert.equal(h.type, "heading");
  assert.equal(h.level, 1);
  assert.equal(q.type, "quote");
  assert.equal(q.children.at(-1).type, "quote");
});

test("inline parsing: nesting, links, images, code, and literal leftovers", () => {
  const nodes = parseInlineNodes("**bold *both*** [x](https://a.b) ![i](https://c.d/e.png) `k` snake_case_name 2 * 3");
  assert.equal(nodes[0].t, "strong");
  assert.ok(nodes.some((n) => n.t === "link" && n.href === "https://a.b"));
  assert.ok(nodes.some((n) => n.t === "image" && n.alt === "i"));
  assert.ok(nodes.some((n) => n.t === "code" && n.text === "k"));
  const tail = nodes.at(-1);
  assert.equal(tail.t, "text");
  assert.match(tail.text, /snake_case_name 2 \* 3/);
});

test("unsafe link and image schemes are dropped", () => {
  assert.equal(sanitizeUrl("javascript:alert(1)"), "");
  assert.equal(sanitizeUrl(" JaVaScRiPt:alert(1)"), "");
  assert.equal(sanitizeUrl("data:text/html;base64,AAAA"), "");
  assert.equal(sanitizeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(sanitizeUrl("mailto:a@b.co"), "mailto:a@b.co");
  assert.equal(sanitizeUrl("#section"), "#section");
  assert.equal(sanitizeUrl("mailto:a@b.co", { image: true }), "");
  assert.equal(sanitizeUrl("data:image/png;base64,AAAA", { image: true }), "data:image/png;base64,AAAA");
});

test("toggling a task flips only that line", () => {
  const text = "- [ ] one\n- [x] two\ntext";
  assert.equal(toggleTaskAtLine(text, 0), "- [x] one\n- [x] two\ntext");
  assert.equal(toggleTaskAtLine(text, 1), "- [ ] one\n- [ ] two\ntext");
  assert.equal(toggleTaskAtLine(text, 2), text);
  assert.equal(toggleTaskAtLine(text, 99), text);
});

test("formatting commands wrap, unwrap and prefix", () => {
  assert.deepEqual(wrapSelection("hello world", 6, 11, "**"), { value: "hello **world**", start: 8, end: 13 });
  assert.equal(wrapSelection("hello **world**", 8, 13, "**").value, "hello world");
  assert.equal(wrapSelection("", 0, 0, "*").value, "*text*");
  assert.equal(toggleLinePrefix("a\nb", 0, 3, "- ").value, "- a\n- b");
  assert.equal(toggleLinePrefix("- a\n- b", 0, 7, "- ").value, "a\nb");
  assert.equal(toggleLinePrefix("a\nb", 0, 3, "", { numbered: true }).value, "1. a\n2. b");
  assert.equal(setHeadingLevel("title", 0, 5, 2).value, "## title");
  assert.equal(setHeadingLevel("## title", 0, 8, 2).value, "title");
  assert.equal(insertLink("see https://x.io", 4, 16).value, "see [link text](https://x.io)");
});

test("Enter continues lists and quotes, and ends them on an empty item", () => {
  assert.equal(continueListOnEnter("- a", 3).value, "- a\n- ");
  assert.equal(continueListOnEnter("1. a", 4).value, "1. a\n2. ");
  assert.equal(continueListOnEnter("- [x] a", 7).value, "- [x] a\n- [ ] ");
  assert.equal(continueListOnEnter("- ", 2).value, "");
  assert.equal(continueListOnEnter("> q", 3).value, "> q\n> ");
  assert.equal(continueListOnEnter("plain", 5), null);
});

test("document normalisation, stats and file names", () => {
  const doc = normalizeMarkdownDoc({ text: 5, viewMode: "nope", title: "  " }, "Fallback");
  assert.equal(doc.text, "");
  assert.equal(doc.viewMode, "split");
  assert.equal(doc.title, "Fallback");
  assert.equal(createMarkdownDoc({ title: "T" }).text, STARTER_MARKDOWN);
  assert.equal(documentStats("one two  three\nfour").words, 4);
  assert.equal(documentStats("").readingMinutes, 0);
  assert.equal(markdownFileName('a/b:c*"d"'), "a-b-c-d-.md");
});

test("Markdown tabs are a recognised workspace mode that survives cloud save and load", () => {
  const tab = { id: "t", type: "markdown", mode: "markdown", markdownDoc: createMarkdownDoc({ title: "Notes" }) };
  assert.equal(isMarkdownTab(tab), true);
  const extensions = withTabModeExtension({}, tab);
  assert.equal(extensions.sketchiziWorkspace.tabMode, MARKDOWN_TAB_MODE);
  assert.equal(extensions.sketchiziWorkspace.markdownDoc.title, "Notes");
  const document = { extensions };
  assert.equal(resolveCloudTabMode(document), MARKDOWN_TAB_MODE);
  const patch = tabPatchForMode(MARKDOWN_TAB_MODE, document);
  assert.equal(patch.type, "markdown");
  assert.equal(patch.markdownDoc.title, "Notes");
  // A plain canvas never gains a Markdown marker.
  assert.deepEqual(withTabModeExtension({}, { type: "canvas" }), {});
});

test("App wiring: new-tab menu, startup chooser, hidden canvas, cloud save", async () => {
  const [app, tabs, canvasTabs, persistence] = await Promise.all([
    read("../src/App.jsx"), read("../src/hooks/useWorkspaceTabs.js"), read("../src/components/app/CanvasTabs.jsx"), read("../src/hooks/useDocumentPersistence.js"),
  ]);
  assert.match(canvasTabs, /mode: "markdown", type: "markdown", title: "Markdown"/);
  assert.match(app, /label: "Markdown"/);
  assert.match(app, /mode === "markdown"\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: "markdown" \}\);\s*return;/);
  assert.match(app, /isThinkingTabActive \|\| isMarkdownTabActive \? "desktop-canvas-view-hidden"/);
  assert.match(app, /<MarkdownTab/);
  assert.match(tabs, /markdownDoc: createMarkdownDoc/);
  assert.match(persistence, /saveMarkdownDocToCloud/);
  const icon = await read("../src/features/workspace/WorkspaceModeIcon.jsx");
  assert.match(icon, /markdown: \{/);
  assert.match(icon, /tab\?\.type === "markdown" \|\| tab\?\.mode === "markdown"\) return "markdown"/);
});

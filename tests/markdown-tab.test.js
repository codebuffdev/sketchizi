import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  assert.deepEqual(list.items.map((i) => i.checked), [true, false, false]);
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
  assert.equal(doc.viewMode, "edit");
  assert.equal(normalizeMarkdownDoc({ viewMode: "split" }).viewMode, "edit");
  assert.equal(normalizeMarkdownDoc({ viewMode: "source" }).viewMode, "source");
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
  assert.match(canvasTabs, /mode: "markdown", type: "markdown", title: "Notebook"/);
  assert.match(await read("../src/features/workspace/welcomeChoices.js"), /label: "Notebook"/);
  assert.match(app, /\["thinking", "network", "markdown", "system-design"\]\.includes\(mode\)\) \{\s*setStartupChooserOpen\(false\);\s*createCanvasTab\(\{ type: mode \}\);\s*return;/);
  assert.match(app, /isThinkingTabActive \|\| isMarkdownTabActive \|\| isNetworkTabActive \? "desktop-canvas-view-hidden"/);
  assert.match(app, /<MarkdownTab/);
  assert.match(tabs, /markdownDoc: createMarkdownDoc/);
  assert.match(persistence, /saveMarkdownDocToCloud/);
  const icon = await read("../src/features/workspace/WorkspaceModeIcon.jsx");
  assert.match(await read("../src/features/workspace/kindIcons.js"), /markdown: "M/);
  assert.match(icon, /tab\?\.type === "markdown" \|\| tab\?\.mode === "markdown"\) return "markdown"/);
});

/* ---------------- Notion-style block editor model ---------------- */
import {
  addTableRow, backspaceAtStart, blocksFromMarkdown, blocksToMarkdown, convertBlock, detectBlockShortcut, detectEnterShortcut,
  detectTaskShortcut, indentListItem, listLabels, mergeNext, mergeRange, pasteBlocks, splitBlock, updateTableCell,
} from "../src/features/markdown/markdownBlocksModel.js";

const types = (blocks) => blocks.map((b) => b.type + (b.level || ""));

test("blocks round-trip to identical Markdown", () => {
  assert.equal(blocksToMarkdown(blocksFromMarkdown(STARTER_MARKDOWN)), STARTER_MARKDOWN);
  const nested = "- a\n  - b\n    - c\n- d\n\n1. x\n2. y\n\n> one\n>\n> two\n";
  assert.equal(blocksToMarkdown(blocksFromMarkdown(nested)), nested);
});

test("typing shortcuts: # - 1. [] > and Enter-on ``` / ---", () => {
  assert.deepEqual(detectBlockShortcut("## "), { type: "heading", level: 2 });
  assert.deepEqual(detectBlockShortcut("#\u00a0"), { type: "heading", level: 1 });
  assert.equal(detectBlockShortcut("####### "), null);
  assert.equal(detectBlockShortcut("#hashtag "), null);
  assert.deepEqual(detectBlockShortcut("- "), { type: "li", ordered: false, checked: null });
  assert.deepEqual(detectBlockShortcut("3. "), { type: "li", ordered: true, number: 3, checked: null });
  assert.equal(detectBlockShortcut("[] ").checked, false);
  assert.equal(detectBlockShortcut("- [x] ").checked, true);
  assert.deepEqual(detectBlockShortcut("> "), { type: "quote" });
  assert.equal(detectBlockShortcut("hello "), null);
  assert.deepEqual(detectBlockShortcut("```"), { type: "code", lang: "" });
  for (const text of ["``", "x ```", "```js"]) assert.equal(detectBlockShortcut(text), null);
  assert.equal(detectTaskShortcut("[ ] "), false);
  assert.equal(detectTaskShortcut("[x] "), true);
  assert.deepEqual(detectEnterShortcut("```js"), { type: "code", lang: "js" });
  assert.deepEqual(detectEnterShortcut("---"), { type: "hr" });
  assert.equal(detectEnterShortcut("plain"), null);
});

test("converting a block keeps its text and id", () => {
  const [p] = blocksFromMarkdown("hello");
  const [h] = convertBlock([p], p.id, { type: "heading", level: 2 });
  assert.equal(h.id, p.id);
  assert.equal(h.md, "hello");
  assert.equal(blocksToMarkdown([h]), "## hello\n");
  const back = convertBlock([h], h.id, { type: "paragraph" });
  assert.equal(blocksToMarkdown(back), "hello\n");
});

test("Enter splits, continues lists, and exits on an empty item", () => {
  const [p] = blocksFromMarkdown("hello world");
  const split = splitBlock([p], p.id, "hello ", "world");
  assert.deepEqual(split.blocks.map((b) => b.md), ["hello ", "world"]);
  assert.equal(split.focus.pos, "start");
  const [h] = blocksFromMarkdown("# Title");
  assert.equal(splitBlock([h], h.id, "Title", "").blocks[1].type, "paragraph");
  const [li] = blocksFromMarkdown("- [x] done");
  const next = splitBlock([li], li.id, "done", "").blocks[1];
  assert.equal(next.type, "li");
  assert.equal(next.checked, false);
  const empty = { ...li, md: "", checked: null };
  assert.equal(splitBlock([empty], empty.id, "", "").blocks[0].type, "paragraph");
  const nested = { ...empty, depth: 1 };
  assert.equal(splitBlock([nested], nested.id, "", "").blocks[0].depth, 0);
});

test("Backspace at the start: un-format first, then merge upwards", () => {
  const blocks = blocksFromMarkdown("# Head\n\ntail");
  const merged = backspaceAtStart(blocks, blocks[1].id);
  assert.equal(merged.blocks.length, 1);
  assert.equal(merged.blocks[0].md, "Headtail");
  assert.equal(merged.join, blocks[0].id);
  const unformat = backspaceAtStart(blocks, blocks[0].id);
  assert.equal(unformat.blocks[0].type, "paragraph");
  assert.equal(backspaceAtStart([blocks[1]], blocks[1].id), null);
  const withRule = blocksFromMarkdown("---\n\ntext");
  assert.deepEqual(backspaceAtStart(withRule, withRule[1].id).blocks.map((b) => b.type), ["paragraph"]); // divider removed, text kept
  assert.equal(mergeNext(blocks.slice(1), blocks[1].id), null);
  const two = blocksFromMarkdown("a\n\nb");
  assert.equal(mergeNext(two, two[0].id).blocks[0].md, "ab");
});

test("list numbering is per run and per depth, and Tab indents under the item above", () => {
  const blocks = blocksFromMarkdown("1. a\n2. b\n  - x\n3. c\n\ntext\n\n5. d\n6. e");
  const labels = listLabels(blocks);
  const ordered = blocks.filter((b) => b.ordered).map((b) => labels.get(b.id));
  assert.deepEqual(ordered, ["1.", "2.", "3.", "5.", "6."]);
  const [a, b] = blocksFromMarkdown("- a\n- b");
  assert.equal(indentListItem([a, b], a.id, 1)[0].depth, 0); // first item cannot indent
  assert.equal(indentListItem([a, b], b.id, 1)[1].depth, 1);
  assert.equal(indentListItem([a, { ...b, depth: 1 }], b.id, -1)[1].depth, 0);
});

test("paste splices parsed Markdown blocks in at the caret", () => {
  const [p] = blocksFromMarkdown("ab");
  const res = pasteBlocks([p], p.id, "a", "b", "# T\n\n- x\n- y");
  assert.deepEqual(types(res.blocks), ["paragraph", "heading1", "li", "li", "paragraph"]);
  assert.equal(res.blocks[0].md, "a");
  assert.equal(res.blocks.at(-1).md, "b");
  const [empty] = blocksFromMarkdown("");
  assert.deepEqual(types(pasteBlocks([empty], empty.id, "", "", "# T").blocks), ["heading1"]);
});

test("deleting across blocks merges the ends", () => {
  const blocks = blocksFromMarkdown("alpha\n\nbeta\n\ngamma");
  const res = mergeRange(blocks, blocks[0].id, blocks[2].id, "al", "mma");
  assert.equal(res.blocks.length, 1);
  assert.equal(res.blocks[0].md, "almma");
  assert.equal(mergeRange(blocksFromMarkdown("a\n\n```\nx\n```"), blocks[0].id, "nope", "", ""), null);
});

test("tables: edit cells, add rows, keep a trailing line to type on", () => {
  let blocks = blocksFromMarkdown("| A | B |\n| --- | :---: |\n| 1 | 2 |");
  const t = blocks[0];
  blocks = updateTableCell(blocks, t.id, 0, 1, "two | pipe");
  blocks = updateTableCell(blocks, t.id, -1, 0, "Head");
  blocks = addTableRow(blocks, t.id);
  const md = blocksToMarkdown(blocks);
  assert.match(md, /\| Head \| B \|/);
  assert.match(md, /\| --- \| :---: \|/);
  assert.match(md, /\| 1 \| two \\\| pipe \|/);
  assert.equal(blocks.at(-1).type, "paragraph"); // something to type after the table
  assert.equal(blocksFromMarkdown(md)[0].rows[0][1], "two | pipe");
});

test("empty paragraphs are not written out; an empty document serialises to nothing", () => {
  assert.equal(blocksToMarkdown(blocksFromMarkdown("")), "");
  assert.equal(blocksToMarkdown(blocksFromMarkdown("a\n\nb")), "a\n\nb\n");
});

test("editor wiring: edit/source toggle, slash menu, no split panes", async () => {
  const src = await read("../src/features/markdown/MarkdownTab.jsx");
  assert.match(src, /toggleSource/);
  assert.match(src, /mdt-slash/);
  assert.doesNotMatch(src, /mdt-preview-pane/);
  assert.match(await read("../src/features/markdown/NotebookDock.jsx"), /Ctrl\/Cmd\+\//);
});

/* ---------------- colours, images, select-all, bottom bar ---------------- */
import { MARKDOWN_COLORS, colorMarkdown, stripColorTags } from "../src/features/markdown/markdownDocModel.js";
import { colorAllBlocks, makeBlock, removeBlockRange } from "../src/features/markdown/markdownBlocksModel.js";
import {
  collapseDataImages, dataUrlBytes, expandDataImages, fitWithin, imageTitleFromWidth, imageToMarkdown, imageWidthFromTitle, parseImageLine,
} from "../src/features/markdown/markdownImages.js";

test("colour runs parse (nested, with bold inside) and unknown colours fall back to plain text", () => {
  const [run] = parseInlineNodes('<span data-tc="red" data-bg="yellow">hi **there**</span>');
  assert.equal(run.t, "color");
  assert.equal(run.tc, "red");
  assert.equal(run.bg, "yellow");
  assert.ok(run.children.some((n) => n.t === "strong"));
  const nested = parseInlineNodes('<span data-tc="red">a <span data-bg="blue">b</span> c</span> tail');
  assert.equal(nested.length, 2);
  assert.equal(nested[0].children.find((n) => n.t === "color").bg, "blue");
  const unknown = parseInlineNodes('<span data-tc="chartreuse">x</span>');
  assert.deepEqual(unknown.map((n) => n.t), ["text"]);
  assert.equal(unknown[0].text, "x");
  const unclosed = parseInlineNodes('<span data-tc="red">never closed');
  assert.ok(unclosed.every((n) => n.t === "text"));
});

test("colour tags are not counted as words or characters", () => {
  const plain = documentStats("hello world");
  const coloured = documentStats('<span data-tc="red">hello</span> <span data-bg="yellow">world</span>');
  assert.equal(coloured.words, plain.words);
  assert.equal(coloured.characters, plain.characters);
  assert.equal(stripColorTags('<span data-tc="red" data-bg="blue">x</span>'), "x");
});

test("colourMarkdown wraps a run, and Default clears colours", () => {
  assert.equal(colorMarkdown("hi", { tc: "red" }), '<span data-tc="red">hi</span>');
  assert.equal(colorMarkdown("hi", { tc: "red", bg: "yellow" }), '<span data-tc="red" data-bg="yellow">hi</span>');
  assert.equal(colorMarkdown('<span data-tc="red">hi</span>', { tc: "default" }), "hi");
  assert.equal(colorMarkdown("   ", { tc: "red" }), "   ");
  assert.equal(MARKDOWN_COLORS.length, 9);
});

test("coloured text survives a trip through blocks and back", () => {
  const md = 'one <span data-tc="green">two</span> three\n';
  assert.equal(blocksToMarkdown(blocksFromMarkdown(md)), md);
  const painted = colorAllBlocks(blocksFromMarkdown("# Title\n\n- item\n\n| a | b |\n| --- | --- |\n| 1 | 2 |"), { bg: "yellow" });
  assert.match(blocksToMarkdown(painted), /# <span data-bg="yellow">Title<\/span>/);
  assert.match(blocksToMarkdown(painted), /- <span data-bg="yellow">item<\/span>/);
  assert.match(blocksToMarkdown(painted), /<span data-bg="yellow">1<\/span>/);
});

test("an image alone on a line is an image block that round-trips, with its width", () => {
  const md = '# T\n\n![a cat](https://x.y/c.png "md-width=40%")\n\nafter\n';
  const blocks = blocksFromMarkdown(md);
  assert.deepEqual(types(blocks), ["heading1", "image", "paragraph"]);
  assert.equal(blocks[1].width, 40);
  assert.equal(blocks[1].alt, "a cat");
  assert.equal(blocksToMarkdown(blocks), md);
  // inside a sentence it stays inline text, and a trailing image block always leaves a line to type on
  assert.equal(blocksFromMarkdown("see ![i](https://x.y/c.png) here")[0].type, "paragraph");
  assert.equal(blocksFromMarkdown("![i](https://x.y/c.png)").at(-1).type, "paragraph");
});

test("image helpers: width titles, awkward URLs, captions", () => {
  assert.equal(imageWidthFromTitle("md-width=60%"), 60);
  assert.equal(imageWidthFromTitle("md-width=100%"), null);
  assert.equal(imageWidthFromTitle("md-width=2%"), 10);
  assert.equal(imageWidthFromTitle("a tooltip"), null);
  assert.equal(imageTitleFromWidth(null), "");
  assert.equal(imageTitleFromWidth(50), "md-width=50%");
  assert.equal(imageToMarkdown({ alt: "a [b]\nc", src: "my pic (1).png" }), "![a b c](<my pic (1).png>)");
  assert.deepEqual(parseImageLine("![x](<my pic.png>)"), { alt: "x", src: "my pic.png", width: null });
  assert.equal(parseImageLine("text ![x](a.png)"), null);
  assert.equal(parseImageLine("![x](a.png)\n![y](b.png)"), null);
  assert.deepEqual(fitWithin(4000, 2000, 1600), { width: 1600, height: 800 });
  assert.deepEqual(fitWithin(300, 200, 1600), { width: 300, height: 200 });
  assert.equal(dataUrlBytes("data:image/png;base64,QUJD"), 3);
});

test("Source view swaps embedded pictures for short tokens and restores them exactly", () => {
  const big = `data:image/webp;base64,${"A".repeat(5000)}`;
  const md = `intro\n\n![one](${big})\n\n![two](${big})\n\n![three](data:image/png;base64,QUJD)\n`;
  const store = new Map();
  const shown = collapseDataImages(md, store);
  assert.ok(shown.length < 200);
  assert.equal(store.size, 2); // the same picture twice shares one token
  assert.equal(expandDataImages(shown, store), md);
  assert.equal(expandDataImages("![x](sketchizi-image:99)", store), "![x](sketchizi-image:99)");
  // the editor still treats the expanded text as image blocks
  assert.deepEqual(types(blocksFromMarkdown(md)), ["paragraph", "image", "image", "image", "paragraph"]);
});

test("deleting across blocks removes dividers, images and tables caught in the range", () => {
  const blocks = blocksFromMarkdown("alpha\n\n---\n\n![i](https://x.y/c.png)\n\nbeta");
  const [a, hr, img, b] = blocks;
  const merged = removeBlockRange(blocks, a.id, b.id, "al", "ta", { startText: true, endText: true, caret: 2 });
  assert.deepEqual(types(merged.blocks), ["paragraph"]);
  assert.equal(merged.blocks[0].md, "alta");
  assert.deepEqual(merged.focus, { key: a.id, pos: 2 });
  // starting on a divider: it goes, and the end block keeps only its tail
  const fromHr = removeBlockRange(blocks, hr.id, b.id, "", "ta", { startText: false, endText: true });
  assert.deepEqual(types(fromHr.blocks), ["paragraph", "paragraph"]);
  assert.equal(fromHr.blocks[1].md, "ta");
  // ending on an image: it goes too, the start keeps its head
  const toImg = removeBlockRange(blocks, a.id, img.id, "al", "", { startText: true, endText: false, caret: 2 });
  assert.equal(toImg.blocks[0].md, "al");
  assert.equal(toImg.blocks.at(-1).md, "beta");
  assert.equal(makeBlock("image", { src: "s" }).type, "image");
});

test("select-all, colour, image and bottom-bar wiring", async () => {
  const [src, css] = await Promise.all([read("../src/features/markdown/MarkdownTab.jsx"), read("../src/features/markdown/markdown-tab.css")]);
  // Ctrl/Cmd+A is claimed before the hidden canvas can swallow it, then Delete / typing / cut / paste act on the whole page
  assert.match(src, /window\.addEventListener\("keydown", onKeyDown, true\)/);
  // first press narrows to the current block, the next press (block already selected) selects the whole page
  assert.match(src, /stopImmediatePropagation\(\);\s*if \(!native && !allSelRef\.current && selectCurrentBlock\(\)\) return;[^\n]*\n\s*selectEverything\(\);/);
  assert.match(src, /live\.cut = /);
  assert.match(src, /live\.paste = /);
  assert.match(src, /is-all-selected/);
  // colours: toolbar menu with both palettes
  assert.match(src, /Text color/);
  assert.match(src, /Background color/);
  assert.match(src, /applyInlineColor/);
  // images: picker, paste, drop, no more window.prompt for the URL
  assert.match(src, /ImagePicker/);
  assert.match(src, /clipboardData\.files/);
  assert.match(src, /dataTransfer\?\.files/);
  assert.doesNotMatch(src, /window\.prompt\("Image URL"/);
  // the formatting tools live in the bottom bar now, not above the page
  assert.doesNotMatch(src, /className="mdt-toolbar"/);
  assert.doesNotMatch(src, /mdt-status/);
  assert.match(src, /<NotebookDock/);
  assert.match(src, /<PhoneWriting/);
  assert.match(css, /\.mdt-menu \{[^}]*bottom: calc\(100% \+ 8px\)/);
  for (const c of MARKDOWN_COLORS) {
    assert.match(css, new RegExp(`\\.mdt-root\\.is-dark \\[data-tc="${c.id}"\\]`));
    assert.match(css, new RegExp(`\\.mdt-root\\.is-light \\[data-bg="${c.id}"\\]`));
  }
});

test("one Download button offers .md and .html, and the bar no longer counts words or repeats the save status", () => {
  const src = readFileSync(new URL("../src/features/markdown/MarkdownTab.jsx", import.meta.url), "utf8");
  const part = (file) => readFileSync(new URL(`../src/features/markdown/${file}.jsx`, import.meta.url), "utf8");
  assert.match(part("NotebookDock"), /onDownloadMarkdown\)\}[^\n]*<kbd>\.md<\/kbd>/);
  assert.match(part("NotebookDock"), /onDownloadHtml\)\}[^\n]*<kbd>\.html<\/kbd>/);
  assert.match(part("PhoneWriting"), /hint="\.md"[^\n]*onDownloadMarkdown\(\)/);
  assert.match(part("PhoneWriting"), /hint="\.html"[^\n]*onDownloadHtml\(\)/);
  assert.doesNotMatch(src, /mdt-saved|} words|} characters|title="Export as HTML"/);
  // Every toolbar menu closes on a click elsewhere, the text size one included.
  assert.match(src, /if \(!menu && !colorMenu && !fontMenu && !sizeMenu && !downloadMenu\) return undefined;/);
});

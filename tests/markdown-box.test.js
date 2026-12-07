import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findSlot, resolveActiveChild, defaultSlotMemory, isPersistentTool, tooltipLabel } from "../src/components/app/primaryDockModel.js";
import { isFenceLine, parseBlocks, parseInline, splitSourceBlocks, splitTableRow } from "../src/features/canvas/markdownBox/markdownParse.js";
import { TOOLBAR_ACTIONS, applyToolbarAction, getEnterAction, hasOpenFence, joinBlocks, leaveBlock, liveBlockKind, sourceToBlocks } from "../src/features/canvas/markdownBox/markdownEditing.js";
import { MD_METRICS, MD_THEMES, clampMdWidth, getMdTheme } from "../src/features/canvas/markdownBox/markdownBoxTheme.js";
import { layoutMarkdownBox, mermaidBlocksOf, wrapRuns } from "../src/features/canvas/markdownBox/markdownBoxLayout.js";
import { getMarkdownBoxGeometry, hitTestMarkdownBox, isMarkdownBoxElement, markdownBoxFileId, normalizeMarkdownBoxData, readMarkdownBox } from "../src/features/canvas/markdownBox/markdownBoxModel.js";
import { mermaidKey, svgForImage } from "../src/features/canvas/markdownBox/mermaidRender.js";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const fakeCtx = () => ({ font: "", measureText: (text) => ({ width: text.length * 7 }) });

/* ------------------------------------------------------------------ dock wiring */

test("Blocks flyout offers the Markdown Text Box as a persistent custom tool", () => {
  const child = findSlot("blocks").tools.find((tool) => tool.id === "markdown-box");
  assert.equal(child.kind, "custom");
  assert.equal(child.tool, "markdownbox");
  assert.equal(tooltipLabel(child), "Markdown Text Box");
  assert.ok(isPersistentTool(child));
  assert.equal(defaultSlotMemory().text, "text", "plain Text stays the Text slot default");
  assert.equal(defaultSlotMemory().blocks, "markdown-box");
  assert.equal(resolveActiveChild({ activeToolType: "selection", customTool: "markdownbox", slotMemory: defaultSlotMemory() }).id, "markdown-box");
});

test("dock, canvas and icons are wired to the Markdown box tool", () => {
  assert.match(read("../src/components/app/PrimaryDock.jsx"), /const CUSTOM_TOOLS = \[[^\]]*"markdownbox"/);
  assert.match(read("../src/components/app/useDockView.js"), /const CUSTOM_TOOLS = \[[^\]]*"markdownbox"/);
  assert.match(read("../src/components/app/SketchiziCanvas.jsx"), /<MarkdownBoxLayer[^>]*apiRef=\{apiRef\}/);
  assert.match(read("../src/components/app/primaryDockIcons.jsx"), /"markdown-box": /);
  const layer = read("../src/components/app/MarkdownBoxLayer.jsx");
  for (const needle of ["sketchizi:activate-tool", "viewportCoordsToSceneCoords", "dblclick", "rethemeMarkdownBoxes"]) assert.match(layer, new RegExp(needle));
});

/* ------------------------------------------------------------------ parser */

test("parseBlocks recognises every block type", () => {
  const blocks = parseBlocks("# H\n\npara **b**\nline two\n\n- a\n- [x] b\n  - c\n\n1. one\n2. two\n\n> q1\n> q2\n\n| a | b |\n|---|:-:|\n| 1 | 2 |\n\n```js\nlet x;\n```\n\n```mermaid\nflowchart TD\nA-->B\n```\n\n---");
  assert.deepEqual(blocks.map((b) => b.type), ["heading", "paragraph", "list", "list", "quote", "table", "code", "mermaid", "hr"]);
  assert.equal(blocks[1].text, "para **b** line two");
  assert.deepEqual(blocks[2].items.map((i) => [i.depth, i.checked]), [[0, null], [0, true], [1, null]]);
  assert.equal(blocks[3].items[1].number, 2);
  assert.deepEqual(blocks[5].align, ["left", "center"]);
  assert.equal(blocks[6].lang, "js");
  assert.equal(blocks[7].code, "flowchart TD\nA-->B");
});

test("heading levels, an unclosed fence and indented-looking text", () => {
  assert.deepEqual(parseBlocks("###### six").map((b) => b.level), [6]);
  assert.equal(parseBlocks("#nospace")[0].type, "paragraph");
  const open = parseBlocks("```js\nconst a = 1;")[0];
  assert.equal(open.type, "code");
  assert.equal(open.closed, false);
  assert.equal(parseBlocks("a | b")[0].type, "paragraph", "a pipe alone is not a table");
});

test("splitSourceBlocks round-trips through joinBlocks", () => {
  const source = "# T\n\nhello\n\n- a\n- b\n\n```js\nx\n\ny\n```";
  assert.deepEqual(splitSourceBlocks(source), ["# T", "hello", "- a\n- b", "```js\nx\n\ny\n```"]);
  assert.equal(joinBlocks(splitSourceBlocks(source)), source);
  assert.deepEqual(sourceToBlocks(""), [""]);
});

test("table rows split on unescaped pipes", () => {
  assert.deepEqual(splitTableRow("| a | b \\| c | d |"), ["a", "b | c", "d"]);
  assert.deepEqual(splitTableRow("a | b"), ["a", "b"]);
});

test("inline runs: nesting, code, links, strike and literal leftovers", () => {
  const runs = parseInline("a **b *c*** `d` [e](http://x) ~~z~~ snake_case *open");
  const find = (text) => runs.find((run) => run.text === text);
  assert.deepEqual([find("b ").bold, find("b ").italic], [true, false]);
  assert.deepEqual([find("c").bold, find("c").italic], [true, true]);
  assert.equal(find("d").code, true);
  assert.equal(find("e").href, "http://x");
  assert.equal(find("z").strike, true);
  assert.match(runs.map((r) => r.text).join(""), /snake_case \*open$/);
  assert.equal(parseInline("\\*not bold\\*").map((r) => r.text).join(""), "*not bold*");
});

/* ------------------------------------------------------------------ editing rules */

test("toolbar has the ten buttons in the specified order", () => {
  assert.deepEqual(TOOLBAR_ACTIONS.map((a) => a.label), ["H1", "H2", "B", "I", "List", "Quote", "</>", "Table", "Mermaid", "Link"]);
});

test("heading buttons toggle the line prefix; B / I / Link wrap the selection", () => {
  assert.equal(applyToolbarAction("h1", { value: "title", selectionStart: 5, selectionEnd: 5 }).value, "# title");
  assert.equal(applyToolbarAction("h2", { value: "# title", selectionStart: 3, selectionEnd: 3 }).value, "## title");
  assert.equal(applyToolbarAction("h2", { value: "## title", selectionStart: 3, selectionEnd: 3 }).value, "title");
  const bold = applyToolbarAction("bold", { value: "hi there", selectionStart: 3, selectionEnd: 8 });
  assert.equal(bold.value, "hi **there**");
  assert.deepEqual([bold.selectionStart, bold.selectionEnd], [5, 10]);
  const empty = applyToolbarAction("italic", { value: "", selectionStart: 0, selectionEnd: 0 });
  assert.equal(empty.value, "*italic text*");
  assert.equal(empty.value.slice(empty.selectionStart, empty.selectionEnd), "italic text");
  const link = applyToolbarAction("link", { value: "", selectionStart: 0, selectionEnd: 0 });
  assert.equal(link.value, "[Markdown Link](https://...)");
  assert.equal(link.value.slice(link.selectionStart, link.selectionEnd), "https://...");
});

test("block buttons insert the specified templates", () => {
  assert.equal(applyToolbarAction("list", {}).text, "- List item 1\n- List item 2");
  assert.equal(applyToolbarAction("quote", {}).text, "> Blockquote text");
  assert.match(applyToolbarAction("code", {}).text, /^```js\n/);
  assert.match(applyToolbarAction("table", {}).text, /^\| Column 1 \| Column 2 \|\n\| --- \| --- \|/);
  const mermaid = applyToolbarAction("mermaid", {}).text;
  assert.match(mermaid, /^```mermaid\nflowchart/);
  assert.equal(parseBlocks(mermaid)[0].type, "mermaid");
  for (const id of ["list", "quote", "code", "table", "mermaid"]) assert.equal(applyToolbarAction(id, {}).kind, "block");
});

test("Enter commits a plain block, but continues lists, quotes, tables and open fences", () => {
  const at = (value, extra = {}) => getEnterAction({ value, selectionStart: value.length, selectionEnd: value.length, ...extra });
  assert.deepEqual(at("# Title"), { type: "commit", value: "# Title" });
  assert.equal(at("- a").text, "\n- ");
  assert.equal(at("3. c").text, "\n4. ");
  assert.equal(at("- [ ] t").text, "\n- [ ] ");
  assert.equal(at("> q").text, "\n> ");
  assert.deepEqual(at("- a\n- "), { type: "commit", value: "- a" }, "empty item ends the list");
  assert.deepEqual(at("> a\n> "), { type: "commit", value: "> a" });
  assert.equal(at("| a | b |").text, "\n| --- | --- |\n| ");
  assert.equal(at("| a | b |\n| --- | --- |\n| 1 | 2 |").text, "\n| ");
  assert.equal(at("```js\nconst a;").text, "\n");
  assert.equal(at("```js\nconst a;\n```").type, "commit");
  assert.equal(at("text", { shiftKey: true }).text, "\n");
  assert.deepEqual(getEnterAction({ value: "hello", selectionStart: 2, selectionEnd: 2 }), { type: "split", before: "he", after: "llo" });
  assert.equal(hasOpenFence("```\nx"), true);
  assert.equal(hasOpenFence("```\nx\n```"), false);
  assert.equal(isFenceLine("```mermaid"), true);
});

test("leaveBlock re-splits pasted text, drops empties and keeps the target block", () => {
  assert.deepEqual(leaveBlock(["a", "b\n\nc", "d"], 1, 2), { blocks: ["a", "b", "c", "d"], active: 3 });
  assert.deepEqual(leaveBlock(["a", "", "d"], 1, 2), { blocks: ["a", "d"], active: 1 });
  assert.deepEqual(leaveBlock(["a", "b"], 1, 0), { blocks: ["a", "b"], active: 0 });
  assert.deepEqual(leaveBlock([""], 0, null), { blocks: [""], active: 0 });
  assert.equal(leaveBlock(["a", "b"], 1, null).active, null);
});

test("live typography follows the typed prefix", () => {
  assert.equal(liveBlockKind("# a"), "h1");
  assert.equal(liveBlockKind("## a"), "h2");
  assert.equal(liveBlockKind("### a"), "h3");
  assert.equal(liveBlockKind("> a"), "quote");
  assert.equal(liveBlockKind("```js"), "code");
  assert.equal(liveBlockKind("plain"), "plain");
  const css = read("../src/styles/markdown-box.css");
  assert.match(css, /\.sk-md-live--h1 \{[^}]*1\.9em[^}]*font-weight: 700/);
  assert.match(css, /\.sk-md-live--h2 \{[^}]*1\.48em/);
  assert.match(css, /\.sk-md-live--h3 \{[^}]*1\.22em/);
  assert.match(css, /\.sk-md-live--quote \{[^}]*3\.5px solid var\(--md-quote-bar\)/);
});

/* ------------------------------------------------------------------ design tokens */

test("design tokens match the reference spec", () => {
  const dark = MD_THEMES.dark;
  assert.equal(dark.surface, "rgba(31, 29, 26, 0.85)");
  assert.equal(dark.editBorder, "#34d399");
  assert.equal(dark.selectBorder, "#60a5fa");
  assert.equal(dark.toolbarDivider, "#322e28");
  assert.equal(dark.chipBg, "#282520");
  assert.equal(dark.chipHover, "#35312b");
  assert.equal(dark.accentCode, "#fcd34d");
  assert.equal(dark.accentMermaid, "#7dd3fc");
  assert.equal(dark.codeBg, "#141210");
  assert.equal(dark.codeBorder, "#302c26");
  assert.equal(MD_METRICS.radius, 10);
  assert.equal(MD_METRICS.minWidth, 140);
  assert.equal(MD_METRICS.border, 1.5);
  assert.equal(getMdTheme("anything"), MD_THEMES.light);
  const css = read("../src/styles/markdown-box.css");
  assert.match(css, /\.sk-md-editor\[data-state="editing"\] \{ border-color: var\(--md-edit-border\)/);
  assert.match(css, /\.sk-md-resize \{[^}]*right: -5px[^}]*width: 10px[^}]*height: 36px[^}]*border-radius: 999px[^}]*cursor: ew-resize/);
  assert.match(css, /\.sk-md-toolbar \{[^}]*gap: 4px[^}]*margin-bottom: 8px[^}]*padding-bottom: 6px/);
  assert.match(css, /\.sk-md-chip \{[^}]*padding: 2px 6px[^}]*border-radius: 4px[^}]*font: 400 11px/);
  assert.match(read("../src/components/app/MarkdownBoxEditor.jsx"), /Type # Heading 1, \*\*bold\*\*, or Markdown\.\.\./);
});

test("width is clamped to the box limits", () => {
  assert.equal(clampMdWidth(10), 140);
  assert.equal(clampMdWidth(99999), 1200);
  assert.equal(clampMdWidth("nope"), 380);
  assert.equal(clampMdWidth(300.4), 300);
});

/* ------------------------------------------------------------------ layout */

test("layout wraps text to the box width and grows with content", () => {
  const ctx = fakeCtx();
  const short = layoutMarkdownBox(ctx, "hello", { width: 300 });
  const long = layoutMarkdownBox(ctx, "word ".repeat(80), { width: 300 });
  assert.equal(short.width, 300);
  assert.ok(long.height > short.height * 3);
  const narrow = layoutMarkdownBox(ctx, "word ".repeat(40), { width: 160 });
  const wide = layoutMarkdownBox(ctx, "word ".repeat(40), { width: 600 });
  assert.ok(narrow.height > wide.height);
});

test("layout produces ops for headings, lists, tables, code and quotes", () => {
  const { ops, height } = layoutMarkdownBox(fakeCtx(), "# T\n\n- a\n- b\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nlet x = 1;\n```\n\n> q", { width: 360, theme: "dark" });
  const kinds = new Set(ops.map((op) => op.kind));
  for (const kind of ["text", "rule", "rect", "box", "frame", "vrule"]) assert.ok(kinds.has(kind), kind);
  assert.ok(height > 150);
  const h1 = ops.find((op) => op.kind === "text" && op.text === "T");
  assert.match(h1.font, /700 28\.5px/);
});

test("an empty box still has a one-line height; width never exceeds the clamp", () => {
  assert.equal(layoutMarkdownBox(fakeCtx(), "", { width: 300 }).height, Math.ceil(MD_METRICS.lineHeight + 2 * (MD_METRICS.border + MD_METRICS.paddingY)));
  assert.equal(layoutMarkdownBox(fakeCtx(), "x", { width: 50 }).width, 140);
});

test("mermaid blocks fall back to a source box until the diagram is available, then draw the image", () => {
  const src = "```mermaid\nflowchart TD\nA-->B\n```";
  const fallback = layoutMarkdownBox(fakeCtx(), src, { width: 360, diagrams: () => null });
  assert.ok(fallback.ops.some((op) => op.kind === "box"));
  assert.ok(!fallback.ops.some((op) => op.kind === "image"));
  const image = { tag: "img" };
  const drawn = layoutMarkdownBox(fakeCtx(), src, { width: 360, diagrams: () => ({ image, width: 200, height: 100 }) });
  const op = drawn.ops.find((o) => o.kind === "image");
  assert.equal(op.image, image);
  assert.equal(op.width, 200);
  assert.equal(mermaidBlocksOf(src).length, 1);
});

test("wrapRuns breaks an over-long word instead of overflowing", () => {
  const lines = wrapRuns(fakeCtx(), [{ text: "x".repeat(100), bold: false, italic: false, code: false, strike: false, href: null }], 100, 15, 0);
  assert.ok(lines.length > 5);
  assert.ok(lines.every((line) => line.width <= 100 + 1e-6));
});

/* ------------------------------------------------------------------ element model */

test("model: normalise, identify, hit-test and geometry", () => {
  const data = normalizeMarkdownBoxData({ source: "a\r\nb", theme: "dark", width: 5000, box: { width: 380.4, height: 90 } });
  assert.deepEqual(data, { v: 1, source: "a\nb", theme: "dark", width: 1200, box: { width: 380, height: 90 } });
  const element = { type: "image", x: 10, y: 20, width: 760, height: 180, customData: { markdownBox: data } };
  assert.equal(isMarkdownBoxElement(element), true);
  assert.equal(isMarkdownBoxElement({ ...element, isDeleted: true }), false);
  assert.equal(isMarkdownBoxElement({ type: "rectangle", customData: { markdownBox: data } }), false);
  assert.equal(readMarkdownBox(element).source, "a\nb");
  assert.equal(getMarkdownBoxGeometry(element, data).scale, 760 / 380);
  assert.equal(hitTestMarkdownBox([element], { x: 100, y: 100 }), element);
  assert.equal(hitTestMarkdownBox([element], { x: 5, y: 100 }), null);
  assert.equal(hitTestMarkdownBox([element], { x: 5, y: 100 }, 6), element);
});

test("file ids change with content, theme, width and diagram state", () => {
  const base = { source: "x", theme: "dark", width: 380 };
  const id = markdownBoxFileId(base);
  assert.notEqual(id, markdownBoxFileId({ ...base, source: "y" }));
  assert.notEqual(id, markdownBoxFileId({ ...base, theme: "light" }));
  assert.notEqual(id, markdownBoxFileId({ ...base, width: 400 }));
  assert.notEqual(id, markdownBoxFileId(base, "0"));
  assert.notEqual(markdownBoxFileId(base, "0"), markdownBoxFileId(base, "1"));
  assert.equal(id, markdownBoxFileId({ ...base }));
});

test("mermaid helpers: cache key and standalone svg sizing", () => {
  assert.notEqual(mermaidKey("A-->B", "dark"), mermaidKey("A-->B", "light"));
  assert.equal(mermaidKey("  A-->B ", "dark"), mermaidKey("A-->B", "dark"));
  const svg = svgForImage('<svg id="x" width="100%" style="max-width: 300px;" viewBox="0 0 300 120"><g/></svg>', 300, 120);
  assert.match(svg, /^<svg id="x" viewBox="0 0 300 120" xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="300" height="120">/);
});

test("package.json declares the mermaid dependency used by the lazy loader", () => {
  assert.match(read("../package.json"), /"mermaid": "\^/);
  assert.match(read("../src/features/canvas/markdownBox/mermaidRender.js"), /import\("mermaid"\)/);
});

test("Markdown Text Box has a registered Alt+Shift+2 chord and no clash", async () => {
  const { SHORTCUT_DEFINITIONS, findShortcutConflicts } = await import("../src/features/commands/keyboardShortcutRegistry.js");
  const chord = SHORTCUT_DEFINITIONS.find((d) => d.id === "sub:markdown-box");
  assert.equal(chord.key, "2");
  assert.equal(chord.slotId, "blocks");
  assert.deepEqual(findShortcutConflicts().duplicates, []);
});

test("committing a new box keeps its text where it was typed (toolbar inset)", () => {
  assert.match(read("../src/components/app/MarkdownBoxEditor.jsx"), /inset: session\.id \? 0 : toolbarHeightRef\.current/);
  assert.match(read("../src/components/app/MarkdownBoxLayer.jsx"), /y: current\.y \+ inset/);
});

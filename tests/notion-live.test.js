import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import {
  buildSyncBody, createNotionLive, describeConflicts, findLiveTab, hasUnsavedChanges, isNotionLiveTab, rebaseText,
} from "../src/features/notion/notionLive.js";
import { blocksFromMarkdown, blocksToMarkdown } from "../src/features/markdown/markdownBlocksModel.js";

const opened = {
  pageId: "1f2e3d4c-5b6a-4789-8abc-def012345678",
  url: "https://www.notion.so/Notes-1f2e3d4c5b6a47898abcdef012345678",
  title: "Notes",
  markdown: "# Notes\n\nFirst paragraph.",
  base: { title: "Notes", revision: "r1", segments: [{ id: "a", markdown: "# Notes", fingerprint: "f1", access: "EDITABLE" }, { id: "b", markdown: "First paragraph.", fingerprint: "f2", access: "EDITABLE" }] },
};

test("a page opened from Notion becomes the tab's live state", () => {
  const live = createNotionLive(opened, "2026-12-16T10:00:00.000Z");
  assert.equal(live.pageId, opened.pageId);
  assert.equal(live.syncedText, opened.markdown);
  assert.equal(live.autoSync, true);
  assert.ok(isNotionLiveTab({ notionLive: live }));
  assert.ok(!isNotionLiveTab({ markdownDoc: {} }));
});

test("a page that is already open is found by id, with or without dashes", () => {
  const tabs = [{ id: "t1" }, { id: "t2", notionLive: createNotionLive(opened) }];
  assert.equal(findLiveTab(tabs, "1F2E3D4C5B6A47898ABCDEF012345678")?.id, "t2");
  assert.equal(findLiveTab(tabs, "00000000-0000-0000-0000-000000000000"), null);
});

test("unsaved changes: text or title differ from the last sync (trailing whitespace ignored)", () => {
  const live = createNotionLive(opened);
  assert.equal(hasUnsavedChanges(live, opened.markdown + "\n", "Notes"), false);
  assert.equal(hasUnsavedChanges(live, opened.markdown + "\n\nMore.", "Notes"), true);
  assert.equal(hasUnsavedChanges(live, opened.markdown, "Renamed"), true);
  assert.equal(hasUnsavedChanges({ ...live, syncedText: null }, opened.markdown, "Notes"), true);
});

test("the sync request carries the base, the editor text and the conflict choice", () => {
  const body = buildSyncBody(createNotionLive(opened), { text: "# Notes\n\nEdited.", title: "Notes", write: true, onConflict: "mine" });
  assert.deepEqual(Object.keys(body).sort(), ["base", "markdown", "onConflict", "pageId", "title", "write"]);
  assert.equal(body.base.segments.length, 2);
  assert.equal(body.base.title, "Notes");
  assert.equal(body.write, true);
  assert.equal(body.onConflict, "mine");
});

test("typing during a sync is re-applied on top of the page Notion returned", () => {
  const sent = "# Notes\n\nFirst paragraph.\n\nSecond.";
  const current = "# Notes\n\nFirst paragraph, edited while saving.\n\nSecond.";
  const result = "# Notes\n\nFirst paragraph.\n\nAdded in Notion.\n\nSecond.";
  assert.equal(rebaseText(sent, current, result), "# Notes\n\nFirst paragraph, edited while saving.\n\nAdded in Notion.\n\nSecond.");
  assert.equal(rebaseText(sent, sent, result), result);
  assert.equal(rebaseText(sent, sent + "\n\nNew at the end.", result), result + "\n\nNew at the end.");
  // The paragraph being edited was also changed in Notion: there is no safe place for the edit.
  assert.equal(rebaseText(sent, current, "# Notes\n\nRewritten in Notion.\n\nSecond."), null);
});

test("conflict messages say what changed on both sides", () => {
  assert.match(describeConflicts([{ kind: "edited_in_notion" }, { kind: "deleted_in_notion" }]), /2 blocks were changed in Notion and here/);
  assert.match(describeConflicts([{ kind: "title" }]), /title was renamed in both places/);
});

test("Markdown rendered from Notion survives an editor re-save unchanged (no needless writes)", () => {
  // Shapes produced by NotionMarkdownWriter (backend) for common Notion blocks.
  const md = [
    "# Title with `code`",
    "**Bold** *ital* ***both*** ~~strike~~ <u>under</u> <span data-tc=\"red\">red</span> [link](https://example.com)",
    "\u200B",
    "Line one\n\u200B\nline three\n\\# not a heading\n1\\. not a list",
    "> Quote one\n> second line",
    "\u200B",
    "> [!TIP]\n> Callout text",
    "- bullet\n- [x] done task\n  - child\n  - [ ] child todo",
    "~~~javascript\nconst fence = \"```\";\n~~~",
    "---",
    "| H1 | **H2** |  |\n| --- | --- | --- |\n| a\\|b |  | c |",
    "![Pic](https://img.example/p.png)",
    "```notion\n📄 Page: Child (edit in Notion)\n```",
  ].join("\n\n");
  const once = blocksToMarkdown(blocksFromMarkdown(md));
  const twice = blocksToMarkdown(blocksFromMarkdown(once));
  assert.equal(twice.trimEnd(), md);
});

test("the sync bar shows each state: synced, unsaved, saving, conflict, reconnect", async () => {
  register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const { NotionLiveBanner } = await import("../src/features/notion/NotionLiveBar.jsx");
  const h = React.createElement;
  const live = createNotionLive(opened, new Date().toISOString());
  const actions = { syncNow() {}, keepMine() {}, keepNotion() {}, setAutoSync() {}, unlink() {}, reconnect() {} };
  const html = (props) => renderToString(h(NotionLiveBanner, { live, dirty: false, status: { state: "idle" }, actions, ...props })).replace(/<!-- -->/g, "");
  assert.match(html({}), /Synced with Notion · just now/);
  assert.match(html({}), /Open in Notion/);
  assert.match(html({ dirty: true }), /Unsaved changes · saving soon/);
  assert.match(html({ status: { state: "saving" } }), /Saving to Notion…/);
  const conflict = html({ status: { state: "conflict", message: "1 block was changed in Notion and here." } });
  assert.match(conflict, /Keep mine/);
  assert.match(conflict, /Keep Notion&#x27;s|Keep Notion's/);
  assert.match(html({ status: { state: "error", message: "Notion authorization expired.", reconnect: true } }), /Reconnect Notion/);
});

test("diagram embeds stay in the editor when Notion's version of the page is shown", async () => {
  const { textAfterSync, stripLocalOnly } = await import("../src/features/notion/notionLive.js");
  const sent = "# Notes\n\n```sketchizi-canvas\nembed-1\n```\n\nFirst paragraph.";
  assert.equal(stripLocalOnly(sent), "# Notes\n\nFirst paragraph.");
  const result = "# Notes\n\nFirst paragraph.\n\nAdded in Notion.";
  const after = textAfterSync({ sentText: sent, editorText: sent, resultText: result });
  assert.equal(after.text, "# Notes\n\n```sketchizi-canvas\nembed-1\n```\n\nFirst paragraph.\n\nAdded in Notion.");
  assert.equal(after.exact, true);
  assert.deepEqual(textAfterSync({ sentText: "a", editorText: "a", resultText: "b" }), { text: "b", exact: true });
});

test("a change made in Notion keeps the empty lines of the page here", async () => {
  const { textAfterSync, keepEmptyLines } = await import("../src/features/notion/notionLive.js");
  const mine = "# Notes\n\n\n\nFirst.\n\n\nSecond.\n\nThird.\n\n\n\n";
  const sync = (resultText, editorText = mine) => textAfterSync({ sentText: mine, editorText, resultText }).text;
  assert.equal(sync("# Notes\n\nFirst.\n\nSecond.\n\nThird.\n\nAdded in Notion."), "# Notes\n\n\n\nFirst.\n\n\nSecond.\n\nThird.\n\nAdded in Notion.\n\n\n\n");
  assert.equal(sync("# Notes\n\nFirst.\n\nReworded in Notion.\n\nThird."), "# Notes\n\n\n\nFirst.\n\n\nReworded in Notion.\n\nThird.\n\n\n\n");
  assert.equal(sync("# Notes\n\nSecond.\n\nThird."), "# Notes\n\n\nSecond.\n\nThird.\n\n\n\n");
  // Typed while the sync was running, empty lines included.
  assert.equal(sync("# Notes\n\nFirst.\n\nSecond.\n\nThird.\n\nNew.", mine.replace("Third.", "\n\nThird, longer.")), "# Notes\n\n\n\nFirst.\n\n\nSecond.\n\n\n\nThird, longer.\n\nNew.\n\n\n\n");
  // The same again changes nothing: empty lines never grow from sync to sync, Notion's own empty paragraphs included.
  const spaced = "A\n\n\u200B\n\n\nB";
  assert.equal(keepEmptyLines(spaced, "A\n\n\u200B\n\nB"), spaced);
  assert.equal(keepEmptyLines(mine, keepEmptyLines(mine, "# Notes\n\nFirst.\n\nSecond.\n\nThird.")), mine);
  // Empty lines inside code are content: Notion's version wins.
  assert.equal(keepEmptyLines("```\na\n\n\n\nb\n```\n\n\nEnd", "```\na\n\nb\n```\n\nEnd"), "```\na\n\nb\n```\n\n\nEnd");
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildLinkAddress, parseLinkAddress, sameAddress, toMarkdownLink } from "../src/features/links/linkAddress.js";
import { ensureAnchor, listLinkTargets, readAnchors, stripAnchors } from "../src/features/links/anchors.js";
import { backlinksFor, buildLinkIndex, resolveStatus } from "../src/features/links/linkIndex.js";
import { buildPickerResults } from "../src/features/links/linkPickerModel.js";

test("addresses round trip for tabs, blocks, code ranges and elements", () => {
  for (const [tab, part] of [["t1", null], ["t1", { kind: "block", id: "a1b2" }], ["t1", { kind: "block", id: "a1b2", lines: [12, 30] }], ["t1", { kind: "el", id: "El_9" }], ["t1", { kind: "item", id: "7" }], ["t1", { kind: "card", id: "c3" }]]) {
    const address = buildLinkAddress(tab, part);
    assert.deepEqual(parseLinkAddress(address), { tabId: tab, part });
  }
  assert.equal(buildLinkAddress("t1", { kind: "block", id: "x", lines: [12, 30] }), "sketchizi://tab/t1#block=x&lines=12-30");
});

test("bad input is rejected, not guessed", () => {
  assert.equal(parseLinkAddress("https://example.com"), null);
  assert.equal(parseLinkAddress("sketchizi://tab/"), null);
  assert.equal(buildLinkAddress("bad id"), "");
  assert.deepEqual(parseLinkAddress("sketchizi://tab/t1#block=a&lines=30-12"), { tabId: "t1", part: { kind: "block", id: "a" } });
  assert.ok(sameAddress("sketchizi://tab/t1#el=a", "sketchizi://tab/t1#el=a"));
  assert.ok(!sameAddress("sketchizi://tab/t1", "sketchizi://tab/t1#el=a"));
  assert.equal(toMarkdownLink("a [b]", "sketchizi://tab/t1"), "[a \\[b\\]](sketchizi://tab/t1)");
});

const DOC = "# Sessions\n\nRefresh tokens rotate.\n\n```ts\nconst a = 1;\nconst b = 2;\n```\n";

test("anchors are added only on demand, reused, and strippable", () => {
  const first = ensureAnchor(DOC, 0);
  assert.ok(first.changed);
  assert.ok(first.text.startsWith(`<!-- ^${first.id} -->\n# Sessions`));
  const again = ensureAnchor(first.text, 1);
  assert.equal(again.changed, false);
  assert.equal(again.id, first.id);
  assert.equal(stripAnchors(first.text), DOC.replace(/\n$/, "\n"));
  assert.equal(readAnchors(first.text).get(first.id), 0);
});

test("link targets list headings, paragraphs and code blocks with their anchors", () => {
  const targets = listLinkTargets(DOC);
  assert.deepEqual(targets.map((t) => t.type), ["heading", "paragraph", "code"]);
  assert.equal(targets[2].lineCount, 2);
  const { text, id } = ensureAnchor(DOC, 0);
  const after = listLinkTargets(text);
  assert.equal(after.find((t) => t.type === "heading").anchorId, id);
  assert.equal(after.filter((t) => t.type === "paragraph").length, 1, "the anchor marker is not a paragraph target");
});

test("backlinks and missing-link status", () => {
  const { text, id } = ensureAnchor(DOC, 0);
  const tabs = [
    { id: "doc", name: "Auth design.md", type: "markdown", markdownDoc: { text } },
    { id: "flow", name: "Login flow", snapshot: { elements: [
      { id: "svc", type: "rectangle", customData: { links: [buildLinkAddress("doc", { kind: "block", id })] } },
      { id: "gone", isDeleted: true, customData: { links: [buildLinkAddress("doc")] } },
    ] } },
    { id: "notes", name: "Notes", type: "markdown", markdownDoc: { text: `See [Auth Service](${buildLinkAddress("flow", { kind: "el", id: "svc" })}) and [old](${buildLinkAddress("flow", { kind: "el", id: "nope" })}).` } },
  ];
  const index = buildLinkIndex(tabs);
  assert.equal(backlinksFor(index, "doc", { kind: "block", id }).length, 1);
  assert.equal(backlinksFor(index, "doc").length, 1, "deleted elements do not link");
  assert.equal(backlinksFor(index, "flow", { kind: "el", id: "svc" })[0].sourceTabId, "notes");
  assert.equal(resolveStatus(tabs, buildLinkAddress("flow", { kind: "el", id: "svc" })), "ok");
  assert.equal(resolveStatus(tabs, buildLinkAddress("flow", { kind: "el", id: "nope" })), "missing-part");
  assert.equal(resolveStatus(tabs, buildLinkAddress("doc", { kind: "block", id: "zzzz" })), "missing-part");
  assert.equal(resolveStatus(tabs, buildLinkAddress("deleted")), "missing-tab");
});

test("picker groups tabs, parts inside tabs, and a create row", () => {
  const tabs = [
    { id: "doc", name: "Auth design.md", type: "markdown", markdownDoc: { text: "# Sessions & token refresh\n\n```ts\nsrc/auth/session.ts\n```\n" } },
    { id: "flow", name: "Login flow", snapshot: { elements: [{ id: "svc", type: "rectangle", text: "Auth Service" }] } },
  ];
  const { sections, flat } = buildPickerResults(tabs, "auth");
  assert.deepEqual(sections.map((s) => s.title), ["Tabs", "Inside Auth design.md", "Inside Login flow", ""]);
  assert.equal(flat.at(-1).action.type, "create");
  assert.equal(flat.at(-1).action.name, "auth");
  assert.equal(buildPickerResults(tabs, "").sections.some((s) => s.rows.some((r) => r.action.type === "create")), false);
});

import { blocksFromMarkdown, blocksToMarkdown, ensureBlockAnchor } from "../src/features/markdown/markdownBlocksModel.js";
import { sanitizeUrl } from "../src/features/markdown/markdownDocModel.js";

test("anchors survive markdown -> blocks -> markdown and never become paragraphs", () => {
  const md = "<!-- ^ab12 -->\n# Sessions\n\nBody.\n\n<!-- ^cd34 -->\n```ts\nx\n```\n";
  const blocks = blocksFromMarkdown(md);
  assert.deepEqual(blocks.map((b) => [b.type, b.anchor]), [["heading", "ab12"], ["paragraph", undefined], ["code", "cd34"], ["paragraph", undefined]]);
  assert.equal(blocksToMarkdown(blocks), md);
});

test("a block gets an anchor on demand and keeps it", () => {
  const blocks = blocksFromMarkdown("# One\n\nTwo\n");
  const first = ensureBlockAnchor(blocks, blocks[1].id);
  assert.ok(first.anchor);
  assert.equal(ensureBlockAnchor(first.blocks, blocks[1].id).anchor, first.anchor);
  assert.match(blocksToMarkdown(first.blocks), new RegExp(`<!-- \\^${first.anchor} -->\\nTwo`));
});

test("sketchizi links are allowed as links, not as images", () => {
  assert.equal(sanitizeUrl("sketchizi://tab/t1#block=ab12"), "sketchizi://tab/t1#block=ab12");
  assert.equal(sanitizeUrl("sketchizi://tab/t1", { image: true }), "");
  assert.equal(sanitizeUrl("javascript:alert(1)"), "");
});

import { describeAddress } from "../src/features/links/linkIndex.js";

test("thinking cards: picker rows, status and labels", () => {
  const tabs = [{ id: "tb", name: "Board", type: "thinking", thinkingBoard: { cards: [{ id: "c1", title: "Rotate keys", body: "" }] } }];
  const { flat } = buildPickerResults(tabs, "rotate");
  assert.deepEqual(flat[0].action, { type: "link", tabId: "tb", part: { kind: "card", id: "c1" } });
  assert.equal(resolveStatus(tabs, buildLinkAddress("tb", { kind: "card", id: "c1" })), "ok");
  assert.equal(resolveStatus(tabs, buildLinkAddress("tb", { kind: "card", id: "zz" })), "missing-part");
  assert.equal(describeAddress(tabs, buildLinkAddress("tb", { kind: "card", id: "c1" })).label, "Board · Rotate keys");
});

test("describeAddress reads like the picker", () => {
  const { text, id } = ensureAnchor("# Sessions\n", 0);
  const tabs = [{ id: "doc", name: "Auth", type: "markdown", markdownDoc: { text } }, { id: "f", name: "Flow", snapshot: { elements: [{ id: "s", text: "Auth Service" }] } }];
  assert.equal(describeAddress(tabs, buildLinkAddress("doc", { kind: "block", id })).label, "Auth · ¶ Sessions");
  assert.equal(describeAddress(tabs, buildLinkAddress("f", { kind: "el", id: "s" })).label, "Flow · Auth Service");
  assert.equal(describeAddress(tabs, buildLinkAddress("nope")).status, "missing-tab");
});

test("canvas-only picker (for diagram embeds) lists canvas tabs and frames, not docs", () => {
  const tabs = [
    { id: "doc", name: "Auth", type: "markdown", markdownDoc: { text: "# x\n" } },
    { id: "f", name: "Login flow", snapshot: { elements: [{ id: "fr", type: "frame", name: "Overview" }] } },
  ];
  const all = buildPickerResults(tabs, "", { canvasOnly: true }).flat.map((r) => r.label);
  assert.deepEqual(all, ["Login flow", "+ New canvas"]); // a diagram can always be created on the spot
  assert.deepEqual(buildPickerResults([], "", { canvasOnly: true }).flat.map((r) => r.action.type), ["create"]);
  assert.equal(buildPickerResults(tabs, "Rate", { canvasOnly: true }).flat.at(-1).label, "+ New canvas called “Rate”…");
  assert.deepEqual(buildPickerResults(tabs, "over", { canvasOnly: true }).flat.map((r) => r.hint), ["Frame", "Create"]);
});

import { scrollWithin } from "../src/features/links/linkBridge.js";

test("scrollWithin moves only the given scroller, to the top or the middle of the target", () => {
  const calls = [];
  const scroller = { scrollTop: 400, getBoundingClientRect: () => ({ top: 100, height: 600 }), scrollTo: (o) => calls.push(o) };
  const el = { getBoundingClientRect: () => ({ top: 900, height: 40 }) };
  assert.equal(scrollWithin(scroller, el, "start"), true);
  assert.equal(calls[0].top, 400 + (900 - 100 - 16)); // target 16px below the scroller's top edge
  scrollWithin(scroller, el, "center");
  assert.equal(calls[1].top, 400 + (900 + 20 - (100 + 300)));
  scrollWithin({ ...scroller, scrollTop: 10 }, { getBoundingClientRect: () => ({ top: 0, height: 10 }) }, "start");
  assert.equal(calls[2].top, 0, "never scrolls above the top");
  assert.equal(scrollWithin(null, el), false);
});

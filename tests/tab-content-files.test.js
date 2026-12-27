import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseDrawing, serializeDrawing } from "../src/fileSystem.js";
import { EXAMPLES } from "../src/features/network-lab/networkExamples.js";
import { STARTER_MARKDOWN, isStarterText } from "../src/features/markdown/markdownDocModel.js";
import { buildClosedTabRecord, describeClosedContent, restoreClosedTab } from "../src/features/workspace/closedTabs.js";
import { resolveCloudTabMode, tabPatchForMode, withTabModeExtension } from "../src/features/workspace/cloudTabMode.js";
import { contentOf, describeContent, hasOwnContent, isContentTab } from "../src/features/workspace/tabContent.js";

const tabs = [
  { id: "n", name: "Office", type: "network", mode: "network", networkLab: EXAMPLES[0].make() },
  { id: "m", name: "Notes", type: "markdown", mode: "markdown", markdownDoc: { title: "Notes", text: "# Hello\n\ntwo words" } },
  { id: "t", name: "Ideas", type: "thinking", mode: "thinking", thinkingBoard: { title: "Ideas", cards: [{ id: "1", text: "x" }] } },
];

test("a file of a Network, Markdown or Thinking tab carries its content, and opens as that tab again", () => {
  for (const tab of tabs) {
    const text = serializeDrawing({ elements: [], appState: {}, files: {}, format: "sketchizi", extensions: withTabModeExtension({}, tab) });
    const drawing = parseDrawing(text), patch = tabPatchForMode(resolveCloudTabMode(drawing), drawing);
    assert.equal(patch.type, tab.type);
    assert.equal(contentOf(patch), contentOf(tab));
  }
});

test("a closed tab without a drawing can be reopened, unless nothing was in it", () => {
  for (const tab of tabs) {
    const record = buildClosedTabRecord(tab, null, 5), back = restoreClosedTab(record, []);
    assert.equal(contentOf(back), contentOf(tab));
    assert.deepEqual(back.snapshot.elements, []);
  }
  assert.equal(describeClosedContent(buildClosedTabRecord(tabs[1])), "4 words");
  assert.equal(buildClosedTabRecord({ ...tabs[1], markdownDoc: { text: STARTER_MARKDOWN } }), null);
  const old = "# Welcome to Markdown\n\nWrite on the left, read on the right. Everything here is **plain Markdown** you own.";
  assert.equal(isStarterText(old), false, "only the whole old sample page counts as empty");
  assert.equal(isStarterText(readFileSync(new URL("./fixtures/old-starter-page.md", import.meta.url), "utf8")), true);
  assert.equal(buildClosedTabRecord({ ...tabs[0], networkLab: { devices: [] } }), null);
  assert.equal(buildClosedTabRecord({ ...tabs[2], thinkingBoard: null }), null);
});

test("a drawing is no content tab", () => {
  const canvas = { type: "canvas", mode: "infinity" };
  assert.deepEqual([isContentTab(canvas), hasOwnContent(canvas), contentOf(canvas), describeContent(canvas)], [false, false, "", ""]);
});

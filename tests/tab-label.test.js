import test from "node:test";
import assert from "node:assert/strict";
import { MAX_TAB_LABEL_CHARACTERS, currentName, findDuplicateTabName, getTabDisplayName, withCurrentName } from "../src/features/workspace/tabLabel.js";
import { normalizeStoredTabs } from "../src/features/workspace/startupTabs.js";
import { normalizeClosedTabs, restoreClosedTab } from "../src/features/workspace/closedTabs.js";

test("canvas tab labels display at most 20 characters without changing the stored name", () => {
  const name = "03-Requirements Clarification Explained: Functional & Non-Functional";
  assert.equal(MAX_TAB_LABEL_CHARACTERS, 20);
  assert.equal(name.length, 68);
  assert.equal(getTabDisplayName(name), name.slice(0, 20));
  assert.equal(getTabDisplayName("x".repeat(70)).length, 20);
});

test("longer tab labels truncate only for display and preserve complete source names", () => {
  const name = "A".repeat(90);
  assert.equal(getTabDisplayName(name).length, 20);
  assert.equal(name.length, 90);
  assert.equal(getTabDisplayName(name, 120), name);
});

test("open canvas tab names cannot be duplicated, ignoring case and whitespace", () => {
  const tabs = [
    { id: "one", name: "System Design" },
    { id: "two", name: "API Gateway" },
    { id: "todo", name: "Todo", isTodoTab: true },
  ];
  assert.equal(findDuplicateTabName(tabs, " system   design ")?.id, "one");
  assert.equal(findDuplicateTabName(tabs, "SYSTEM DESIGN", "one"), null);
  assert.equal(findDuplicateTabName(tabs, "todo"), null);
  assert.equal(findDuplicateTabName(tabs, "New Canvas"), null);
});

test("boards made when Brainstorming was called Thinking Board carry the new name, everywhere", () => {
  const board = { title: "Thinking Board 1", cards: [{ id: "a", title: "Thinking Board 1" }] };
  const [old, own, canvas] = normalizeStoredTabs([
    { id: "1", type: "thinking", mode: "thinking", name: "Thinking Board 1", thinkingBoard: board },
    { id: "2", type: "thinking", mode: "thinking", name: "My Thinking Board 1", thinkingBoard: { title: "My Thinking Board 1" } },
    { id: "3", name: "Thinking Board 1" },
  ]);
  assert.equal(old.name, "Brainstorm 1");
  assert.equal(old.thinkingBoard.title, "Brainstorm 1");
  assert.equal(old.thinkingBoard.cards, board.cards, "what is on the board is not touched");
  assert.equal(own.name, "My Thinking Board 1", "a name someone typed stays");
  assert.equal(canvas.name, "Thinking Board 1", "only Brainstorming tabs");
  const record = { closedId: "c", closedAt: 1, name: "Thinking Board 2", tab: { type: "thinking", name: "Thinking Board 2", thinkingBoard: { title: "Thinking Board 2" } }, snapshot: { elements: [] } };
  const [closed] = normalizeClosedTabs([record]);
  assert.equal(closed.name, "Brainstorm 2");
  assert.equal(restoreClosedTab(record).thinkingBoard.title, "Brainstorm 2");
  assert.equal(currentName("Thinking Board"), "Thinking Board");
  assert.equal(currentName(undefined), undefined);
});

test("a tab named Markdown by the app is now a Notebook, also when it comes back from the cloud or the closed tabs", () => {
  const doc = { title: "Markdown 3", text: "# My words" };
  const tab = withCurrentName({ id: "a", type: "markdown", mode: "markdown", name: "Markdown 3", markdownDoc: doc });
  assert.equal(tab.name, "Notebook 3");
  assert.deepEqual(tab.markdownDoc, { title: "Notebook 3", text: "# My words" });
  assert.equal(currentName("Markdown tips"), "Markdown tips", "a name someone typed stays");
  assert.equal(withCurrentName({ type: "canvas", name: "Markdown 1" }).name, "Markdown 1", "only this kind of tab");
});

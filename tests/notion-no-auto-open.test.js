import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../src/features/notion/${file}`, import.meta.url), "utf8");

test("saving to Notion never opens the page by itself", () => {
  const dialog = read("NotionPublishDialog.jsx");
  assert.doesNotMatch(dialog, /window\.open/);
  assert.doesNotMatch(dialog, /openAfter/);
});

test("after a save the panel asks, and only a click opens Notion", () => {
  const progress = read("NotionPublishProgress.jsx");
  assert.match(progress, /Open the page in Notion now\?/);
  assert.match(progress, /Not now/);
  assert.doesNotMatch(progress, /window\.open/);
  assert.match(progress, /<OpenInNotionPrompt url=\{job\.notionPageUrl\} \/>/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isUnconfirmed, pageTitleOf } from "../src/features/notion/notionTitles.js";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("a destination without a recorded title never renders as “null”", () => {
  assert.equal(pageTitleOf({ notionPageTitle: null }), "Notion page");
  assert.equal(pageTitleOf({ notionPageTitle: "null" }, "linked page"), "linked page");
  assert.equal(pageTitleOf({}), "Notion page");
  assert.equal(pageTitleOf({ notionPageTitle: "  Markdown 1 " }), "Markdown 1");
  const dialog = read("../src/features/notion/NotionPublishDialog.jsx");
  assert.doesNotMatch(dialog, /destination\.target\.notionPageTitle\}/);
  assert.match(dialog, /pageTitleOf\(destination\.target, "your linked page"\)/);
  assert.match(read("../src/features/notion/NotionDestinationField.jsx"), /pageTitleOf\(t, "Linked page"\)/);
});

test("content Notion received but Sketchizi could not confirm shows as a warning, not a red failure", () => {
  assert.equal(isUnconfirmed("publish_unconfirmed"), true);
  assert.equal(isUnconfirmed("notion_unavailable"), false);
  const destinations = read("../src/features/notion/NotionPublishedDestinations.jsx");
  assert.match(destinations, /isUnconfirmed\(target\.lastJobErrorCode\)\s*\?\s*\["Check page", "is-warn"\]/);
  const history = read("../src/features/notion/NotionPublishingHistory.jsx");
  assert.match(history, /isUnconfirmed\(item\.errorCode\) \? "Check page" : "Failed"/);
  const progress = read("../src/features/notion/NotionPublishProgress.jsx");
  assert.match(progress, /Published, but not confirmed/);
});

import test from "node:test";
import assert from "node:assert/strict";
import { pageRefOf, whenLabel } from "../src/features/notion/notionTitles.js";

test("whenLabel reads naturally for today, yesterday and older dates", () => {
  const now = new Date(2026, 11, 16, 15, 0);
  assert.match(whenLabel(new Date(2026, 11, 16, 12, 8), now), /^Today, /);
  assert.match(whenLabel(new Date(2026, 11, 15, 20, 30), now), /^Yesterday, /);
  assert.match(whenLabel(new Date(2026, 10, 3, 9, 15), now), /^Nov 3, /);
  assert.match(whenLabel(new Date(2025, 10, 3, 9, 15), now), /2025/);
  assert.equal(whenLabel(null, now), "");
  assert.equal(whenLabel("not a date", now), "");
});

test("pageRefOf returns the last four id characters so same-titled pages can be told apart", () => {
  assert.equal(pageRefOf("https://www.notion.so/Markdown-1-438d872b594c81e88f6a0037125975ff"), "75ff");
  assert.equal(pageRefOf("https://www.notion.so/abc"), "");
  assert.equal(pageRefOf(""), "");
  assert.equal(pageRefOf(null), "");
});

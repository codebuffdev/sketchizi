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

import { register } from "node:module";
register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
const React = (await import("react")).default;
const { renderToString } = await import("react-dom/server");
const h = React.createElement;
const html = (element) => renderToString(element).replace(/<!-- -->/g, "");
const { default: NotionRoute } = await import("../src/features/notion/NotionRoute.jsx");
const { default: NotionDestinationTabs } = await import("../src/features/notion/NotionDestinationTabs.jsx");

test("the route shows a placeholder until a destination is chosen, then the chosen page and how it is written", () => {
  const empty = html(h(NotionRoute, { sourceTitle: "Rate limiter", destination: null }));
  assert.match(empty, /Rate limiter/);
  assert.match(empty, /Choose a destination/);
  assert.doesNotMatch(empty, /is-ready/);
  const ready = html(h(NotionRoute, { sourceTitle: "Rate limiter", destination: { title: "Markdown 1", note: "Linked page", relation: "replaces section" } }));
  assert.match(ready, /is-ready/);
  assert.match(ready, /Markdown 1/);
  assert.match(ready, /replaces section/);
});

test("destination tabs offer Linked pages only when the document has linked pages", () => {
  const none = html(h(NotionDestinationTabs, { mode: "create", linkedCount: 0 }));
  assert.doesNotMatch(none, /Linked pages/);
  assert.match(none, /New page/);
  assert.match(none, /Existing page/);
  const some = html(h(NotionDestinationTabs, { mode: "target", linkedCount: 2 }));
  assert.match(some, /Linked pages/);
  assert.match(some, /Only the Sketchizi section of the page is replaced/);
});

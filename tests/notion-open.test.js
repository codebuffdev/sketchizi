import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { buildSections, isNotionLink, shortAgo, whenText } from "../src/features/notion/notionOpenModel.js";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const page = (id, extra = {}) => ({ id, title: `Page ${id}`, parent: { type: "workspace" }, lastEditedTime: "2026-12-17T10:00:00Z", ...extra });

test("links and ids are recognised as Notion links; search text is not", () => {
  assert.ok(isNotionLink("https://www.notion.so/acme/Plan-1f2e3d4c5b6a47898abcdef012345678"));
  assert.ok(isNotionLink("1f2e3d4c5b6a47898abcdef012345678"));
  assert.ok(!isNotionLink("rate limiter"));
});

test("times read like the design: 2h ago, 1d ago, Oct 12", () => {
  assert.equal(shortAgo("2026-12-17T10:00:00Z", NOW), "2h ago");
  assert.equal(shortAgo("2026-12-16T12:00:00Z", NOW), "1d ago");
  assert.equal(shortAgo("2026-10-12T12:00:00Z", NOW), "Oct 12");
  assert.equal(whenText({ when: "2026-12-14T12:00:00Z", whenLabel: "Opened" }, NOW), "Opened 3d ago");
});

test("All Recent shows pinned, then opened here, then edited in Notion, each page once", () => {
  const pinned = [{ id: "p1", title: "Pinned", path: ["Eng"] }];
  const opened = [{ id: "o1", title: "Opened", path: [], openedAt: "2026-12-15T12:00:00Z" }, { id: "p1", title: "Pinned", path: [] }];
  const server = { recentDestinations: [page("o1")], recentlyEdited: [page("e1"), page("p1")] };
  const sections = buildSections({ filter: "recent", query: "", pinned, opened, server });
  assert.deepEqual(sections.map((s) => s.title), ["Pinned & Favorites", "Recently opened", "Recently edited in Notion"]);
  assert.deepEqual(sections.map((s) => s.rows.map((r) => r.page.id)), [["p1"], ["o1"], ["e1"]]);
  assert.equal(sections[0].rows[0].pinned, true);
});

test("Pages and Databases split ordinary pages from database rows", () => {
  const all = [page("a"), page("b", { isDatabaseRow: true, parent: { type: "database_id" } })];
  const base = { query: "", pinned: [], opened: [], server: null, all };
  assert.deepEqual(buildSections({ ...base, filter: "pages" })[0].rows.map((r) => r.page.id), ["a"]);
  assert.deepEqual(buildSections({ ...base, filter: "databases" })[0].rows.map((r) => r.page.id), ["b"]);
  assert.equal(buildSections({ ...base, filter: "shared" })[0].rows.length, 2);
  assert.deepEqual(buildSections({ ...base, filter: "favorites" }), []);
});

test("the picker renders the design: header, account, search, chips, sections, Open on the highlighted row", async () => {
  register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const { NotionOpenView } = await import("../src/features/notion/NotionOpenDialog.jsx");
  const sections = buildSections({ filter: "recent", query: "", pinned: [{ id: "p1", title: "Rate Limiter System Design", path: ["Engineering", "Architecture"], isDatabaseRow: true }], opened: [], server: { recentlyEdited: [page("e1")] } });
  const noop = () => {};
  const html = renderToString(React.createElement(NotionOpenView, {
    status: { configured: true, connected: true, workspaceName: "Personal Workspace" }, query: "", filter: "recent", sections, selectedKey: "p1",
    openingKey: "", loading: false, error: "", notice: null, onQuery: noop, onFilter: noop, onSelect: noop, onOpen: noop, onOpenLink: noop,
    onTogglePin: noop, onRefresh: noop, onClose: noop,
  })).replace(/<!-- -->/g, "");
  for (const text of ["Open from Notion", "Personal Workspace", "Connected", "Open Link", "All Recent", "Favorites", "Shared with Me",
    "Pinned &amp; Favorites", "Recently edited in Notion", "Engineering &gt; Architecture", "Database", "Enter to Open", "Esc to Close"]) {
    assert.ok(html.includes(text), text);
  }
  assert.equal((html.match(/class="nop-open"/g) || []).length, 1, "Open shows on the highlighted row only");
});

test("page links from every Notion domain are recognised, including app.notion.com share links", () => {
  for (const link of [
    "https://app.notion.com/p/codebuffdev/S-18-19-Dependency-pulling-2fa666f386ae8040a697f1a0ec7c2f77?source=copy_link",
    "https://www.notion.so/codebuffdev/S-18-19-Dependency-pulling-2fa666f386ae8040a697f1a0ec7c2f77",
    "notion.so/2fa666f386ae8040a697f1a0ec7c2f77",
    "https://acme.notion.site/Plan-2fa666f386ae8040a697f1a0ec7c2f77",
    "2fa666f3-86ae-8040-a697-f1a0ec7c2f77",
  ]) assert.ok(isNotionLink(link), link);
  assert.ok(!isNotionLink("https://example.com/2fa666f386ae8040a697f1a0ec7c2f77"));
  assert.ok(!isNotionLink("https://app.notion.com/p/codebuffdev"));
});

test("search results put the best title match first (exact, then starts with, then contains)", async () => {
  const { rankByTitle, titleScore } = await import("../src/features/notion/notionOpenModel.js");
  const results = [
    "k8s namespace", "Java 8: March-18-2014", "QNA: LambdaExpression ?", "QNA: Why Java8? (old)", "QNA: Why Java8?", "Why Java8 matters",
  ].map((title, i) => ({ id: String(i), title }));
  assert.deepEqual(rankByTitle(results, "QNA: Why Java8?").map((p) => p.title).slice(0, 3), ["QNA: Why Java8?", "QNA: Why Java8? (old)", "Why Java8 matters"]);
  assert.equal(titleScore("QNA: Why Java8?", "qna why java8"), 5, "case and punctuation do not matter");
  assert.equal(titleScore("k8s namespace", "QNA: Why Java8?"), 0);
  // The highlighted (first) row is the exact match, so Enter opens it.
  const sections = buildSections({ filter: "recent", query: "QNA: Why Java8?", pinned: [], opened: [], server: null, results });
  assert.equal(sections[0].rows[0].page.title, "QNA: Why Java8?");
});

test("Save to Notion: each result shows its full path, the matched words, and a › to browse inside", async () => {
  register("./fixtures/notion-jsx-loader.mjs", import.meta.url);
  const React = (await import("react")).default;
  const { renderToString } = await import("react-dom/server");
  const { Highlighted, pageLocation, destinationCrumbs } = await import("../src/features/notion/NotionDestinationField.jsx");
  const page = { id: "p1", title: "Rate Limiter System Design", path: ["Engineering", "Architecture", "System Design"], parent: { type: "page_id", title: "System Design" } };
  assert.equal(pageLocation(page), "Engineering › Architecture › System Design");
  assert.equal(pageLocation({ parent: { type: "page_id", title: "Parent" } }), "Parent", "older replies without a path still show the parent");
  assert.deepEqual(destinationCrumbs({ mode: "create", page }, "codebuffdev"), ["codebuffdev", "Engineering", "Architecture", "System Design", "Rate Limiter System Design"]);
  const html = renderToString(React.createElement("span", null, React.createElement(Highlighted, { text: "Rate Limiter System Design", query: "system design" })));
  assert.match(html, /<mark class="nsv-match">System<\/mark> <mark class="nsv-match">Design<\/mark>/);
  const source = (await import("node:fs")).readFileSync(new URL("../src/features/notion/NotionDestinationField.jsx", import.meta.url), "utf8");
  assert.match(source, /rankByTitle\(state\.pages, query\)/, "search results are ranked by title match");
  assert.match(source, /notionClient\.childPages\(page\.id\)/, "› lists the pages inside");
});

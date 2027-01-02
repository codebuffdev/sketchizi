import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { notionOpenFailure, readNotionOpenLink, stripNotionOpenLink } from "../src/features/notion/notionLinkParams.js";

const ID = "1a2b3c4d5e6f7081920a1b2c3d4e5f60";

test("reads the page id (with or without dashes) and the optional tab id", () => {
  assert.deepEqual(readNotionOpenLink(`https://x.dev/?notionPage=${ID}&sketchiziTab=tab-7`), { pageId: ID, tabId: "tab-7" });
  assert.deepEqual(readNotionOpenLink("https://x.dev/?notionPage=1a2b3c4d-5e6f-7081-920a-1b2c3d4e5f60"), { pageId: ID, tabId: "" });
  assert.deepEqual(readNotionOpenLink("https://x.dev/?sketchiziTab=abc"), { pageId: "", tabId: "abc" });
  assert.equal(readNotionOpenLink("https://x.dev/?foo=1"), null);
  assert.deepEqual(readNotionOpenLink("https://x.dev/?notionPage=not-an-id"), { pageId: "", tabId: "" });
});

test("strips only the link's own parameters", () => {
  assert.equal(stripNotionOpenLink(`https://x.dev/?notionPage=${ID}&sketchiziTab=t&keep=1#h`), "/?keep=1#h");
  assert.equal(stripNotionOpenLink("https://x.dev/?notionManaged=start&target=abc"), "/");
  assert.equal(stripNotionOpenLink("https://x.dev/?target=mine&notionPage=" + ID), "/?target=mine");
});

test("failures: sign in and connect keep the link, others explain", () => {
  assert.equal(notionOpenFailure({ code: "unauthorized", status: 401 }).action, "sign-in");
  assert.equal(notionOpenFailure({ code: "notion_not_connected" }).action, "connect");
  assert.equal(notionOpenFailure({ code: "notion_authorization_required" }).action, "connect");
  const denied = notionOpenFailure({ code: "notion_page_not_accessible", status: 404 });
  assert.equal(denied.action, "error");
  assert.match(denied.message, /share it with you in Notion/);
});

test("App: local tab first, else the Notion page opens as a synced tab; sign-in/connect keep the link", () => {
  const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /if \(link\.tabId && canvasTabs\.some\(\(tab\) => tab\.id === link\.tabId\)\)/);
  assert.match(app, /notionClient\.livePage\(link\.pageId\)/);
  assert.match(app, /openNotionPageInTab\(\{ title: opened\.title \|\| "Untitled", markdown: opened\.markdown \|\| "", notionLive: createNotionLive\(opened\) \}\)/); // the one way in, which asks about a divided canvas
  assert.match(app, /type: "markdown", markdownText: markdown, extra: \{ notionLive: live \}/);
  assert.match(app, /"sketchizi:auth-required", \{\s*detail: \{ message: next\.message, returnTo: window\.location\.pathname \+ window\.location\.search/);
  assert.match(app, /setNotionOpenDialog\(true\);/);
});

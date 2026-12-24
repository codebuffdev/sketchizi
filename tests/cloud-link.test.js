import test from "node:test";
import assert from "node:assert/strict";
import { forgetCloudLink, isDeadCloudLink, readCloudLink, withoutCloudLink } from "../src/features/workspace/cloudLink.js";

const LINK = "https://app.test/?editor=1&cloudDiagramId=d1&cloudProjectId=p1&x=2#top";

test("a cloud link is read, and taken out without touching the rest of the address", () => {
  assert.deepEqual(readCloudLink(LINK), { diagramId: "d1", projectId: "p1" });
  assert.deepEqual(readCloudLink("https://app.test/"), { diagramId: "", projectId: "" });
  assert.equal(withoutCloudLink(LINK), "/?editor=1&x=2#top");
});

test("forgetting the link replaces the address once, and does nothing without a link", () => {
  const before = globalThis.window;
  const calls = [];
  const location = { href: LINK };
  globalThis.window = { location, history: { state: 7, replaceState: (state, _, url) => { calls.push([state, url]); location.href = `https://app.test${url}`; } } };
  try { forgetCloudLink(); forgetCloudLink(); } finally { globalThis.window = before; }
  assert.deepEqual(calls, [[7, "/?editor=1&x=2#top"]]);
});

test("only a file that is gone or not yours ends the link; a lost connection may be tried again", () => {
  assert.ok([403, 404, 410].every((status) => isDeadCloudLink({ status })));
  assert.ok([undefined, 0, 401, 500, 503].every((status) => !isDeadCloudLink({ status })));
});

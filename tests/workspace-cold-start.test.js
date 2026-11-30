import assert from "node:assert/strict";
import test from "node:test";
import { invalidateCsrfToken } from "../src/features/auth/csrfClient.js";
import { workspaceClient, workspaceColdStart } from "../src/features/workspace/workspaceClient.js";

const originalFetch = globalThis.fetch;
const originalTuning = { ...workspaceColdStart };
test.afterEach(() => {
  globalThis.fetch = originalFetch;
  Object.assign(workspaceColdStart, originalTuning);
  invalidateCsrfToken();
});

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("a cloud save waits out a sleeping backend instead of failing with the security-token banner", async () => {
  Object.assign(workspaceColdStart, { budgetMs: 8000, retryDelayMs: 5 });
  let tokenCalls = 0;
  let writes = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/csrf") {
      tokenCalls += 1;
      if (tokenCalls <= 3) return json({}, 503);           // backend still waking up
      return json({ token: "warm", headerName: "X-XSRF-TOKEN" });
    }
    writes += 1;
    return json({ id: "d1", revision: 2 });
  };
  const result = await workspaceClient.saveDiagram("d1", 1, { elements: [] });
  assert.equal(result.revision, 2);
  assert.equal(writes, 1, "the save itself is sent exactly once");
  assert.ok(tokenCalls >= 4);
});

test("network failures and timeouts while the backend wakes are also waited out", async () => {
  Object.assign(workspaceColdStart, { budgetMs: 8000, retryDelayMs: 5 });
  let tokenCalls = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/csrf") {
      tokenCalls += 1;
      if (tokenCalls <= 2) throw new TypeError("Failed to fetch");
      return json({ token: "warm", headerName: "X-XSRF-TOKEN" });
    }
    return json({ id: "d1", revision: 2 });
  };
  assert.equal((await workspaceClient.saveDiagram("d1", 1, {})).revision, 2);
});

test("a backend that never recovers still surfaces the banner once the budget is spent", async () => {
  Object.assign(workspaceColdStart, { budgetMs: 300, retryDelayMs: 5 });
  let writes = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/csrf") return json({}, 503);
    writes += 1;
    return json({});
  };
  await assert.rejects(workspaceClient.saveDiagram("d1", 1, {}), /Could not obtain a security token/);
  assert.equal(writes, 0, "no write is sent without a token");
});

test("a non-transient token failure (4xx) is final and is not waited on", async () => {
  Object.assign(workspaceColdStart, { budgetMs: 8000, retryDelayMs: 5 });
  let tokenCalls = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/csrf") { tokenCalls += 1; return json({ error: "not found" }, 404); }
    return json({});
  };
  await assert.rejects(workspaceClient.saveDiagram("d1", 1, {}), /Could not obtain a security token/);
  assert.equal(tokenCalls, 1);
});

test("writes with a usable token are unaffected: one token call, one save", async () => {
  let tokenCalls = 0;
  let writes = 0;
  globalThis.fetch = async (url) => {
    if (url === "/api/auth/csrf") { tokenCalls += 1; return json({ token: "t", headerName: "X-XSRF-TOKEN" }); }
    writes += 1;
    return json({ id: "d1", revision: 2 });
  };
  await workspaceClient.saveDiagram("d1", 1, {});
  assert.equal(tokenCalls, 1);
  assert.equal(writes, 1);
});

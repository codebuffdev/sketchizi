import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/workspace/[[path]].js";

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });

test("gateway refuses an unconfigured workspace backend without caching", async () => {
  const response = await onRequest({ request: new Request("https://sketchizi.pages.dev/api/workspace/projects"), env: {} });
  assert.equal(response.status, 503);
  assert.match(response.headers.get("cache-control"), /no-store/);
});

test("mutating request requires same-origin Origin and CSRF cookie/header pair", async () => {
  const missingOrigin = await onRequest({
    request: new Request("https://sketchizi.pages.dev/api/workspace/projects", {
      method: "POST", headers: { "content-type": "application/json", cookie: "XSRF-TOKEN=token", "x-xsrf-token": "token" }, body: "{}"
    }),
    env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" }
  });
  assert.equal(missingOrigin.status, 403);
  assert.equal((await missingOrigin.json()).code, "origin_rejected");

  const missingCsrf = await onRequest({
    request: new Request("https://sketchizi.pages.dev/api/workspace/projects", {
      method: "POST", headers: { origin: "https://sketchizi.pages.dev", "content-type": "application/json" }, body: "{}"
    }),
    env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" }
  });
  assert.equal(missingCsrf.status, 403);
  assert.equal((await missingCsrf.json()).code, "csrf_rejected");
});

test("gateway proxies authenticated request with session, CSRF, and no-store headers", async () => {
  let upstreamUrl;
  let upstreamOptions;
  globalThis.fetch = async (url, options) => {
    upstreamUrl = String(url);
    upstreamOptions = options;
    return Response.json({ ok: true }, { status: 200, headers: { "cache-control": "public, max-age=3600" } });
  };
  const response = await onRequest({
    request: new Request("https://sketchizi.pages.dev/api/workspace/projects?limit=2", {
      headers: { cookie: "SESSION=session-id; XSRF-TOKEN=csrf-token", accept: "application/json" }
    }),
    env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" }
  });
  assert.equal(response.status, 200);
  assert.equal(upstreamUrl, "https://backend.example.test/api/workspace/projects?limit=2");
  assert.equal(upstreamOptions.headers.get("cookie"), "SESSION=session-id; XSRF-TOKEN=csrf-token");
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await response.json(), { ok: true });
});

test("gateway rejects non-workspace paths and disallows arbitrary methods", async () => {
  const badPath = await onRequest({ request: new Request("https://sketchizi.pages.dev/api/workspace/../auth/me"), env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" } });
  assert.ok([400, 404].includes(badPath.status));
  const badMethod = await onRequest({ request: new Request("https://sketchizi.pages.dev/api/workspace/projects", { method: "OPTIONS" }), env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" } });
  assert.equal(badMethod.status, 405);
});

// File names are checked by the backend, in one step with the write. The gateway used to download every file of the project for it.
const send = (path, method, body, headers = {}) => onRequest({
  request: new Request(`https://sketchizi.pages.dev/api/workspace${path}`, {
    method, body, headers: { origin: "https://sketchizi.pages.dev", cookie: "SESSION=session; XSRF-TOKEN=csrf", "x-xsrf-token": "csrf", "content-type": "application/json", ...headers },
  }),
  env: { AUTH_SERVICE_ORIGIN: "https://backend.example.test" },
});

test("creating and renaming a file is one request to the backend, sent on as it came", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push([options.method, new URL(String(url)).pathname + new URL(String(url)).search, await new Response(options.body).text()]);
    return Response.json({ id: "d1" });
  };
  const created = JSON.stringify({ projectId: "project-1", name: "System Design", clientId: "client-42" });
  assert.equal((await send("/diagrams", "POST", created)).status, 200);
  assert.equal((await send("/diagrams/d1?view=light", "PATCH", '{"name":"New name"}')).status, 200);
  assert.deepEqual(calls, [["POST", "/api/workspace/diagrams", created], ["PATCH", "/api/workspace/diagrams/d1?view=light", '{"name":"New name"}']]);
});

test("the backend's own answer reaches the app: a taken name, or a file of someone else", async () => {
  for (const [status, code] of [[409, "duplicate_diagram_name"], [404, "not_found"]]) {
    globalThis.fetch = async () => Response.json({ error: "No.", code }, { status });
    const response = await send("/diagrams/d1", "PATCH", '{"name":"New name"}');
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }
});

test("a compressed upload is passed on untouched, with the header that says so", async () => {
  const bytes = new Uint8Array([31, 139, 8, 0, 255, 1, 2, 3]);
  let got;
  globalThis.fetch = async (url, options) => { got = { headers: options.headers, body: new Uint8Array(await new Response(options.body).arrayBuffer()) }; return Response.json({}); };
  assert.equal((await send("/diagrams/d1", "PUT", bytes, { "x-sketchizi-encoding": "gzip", "if-match": "3" })).status, 200);
  assert.equal(got.headers.get("x-sketchizi-encoding"), "gzip");
  assert.equal(got.headers.get("if-match"), "3");
  assert.deepEqual(got.body, bytes);
});

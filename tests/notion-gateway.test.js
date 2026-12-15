import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/api/notion/[[path]].js";

const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });
const env = { AUTH_SERVICE_ORIGIN: "https://backend.example.test" };
const PAGES = "https://sketchizi.pages.dev";

test("refuses an unconfigured backend and invalid paths without caching", async () => {
  const unconfigured = await onRequest({ request: new Request(`${PAGES}/api/notion/status`), env: {} });
  assert.equal(unconfigured.status, 503);
  assert.match(unconfigured.headers.get("cache-control"), /no-store/);
  const traversal = await onRequest({ request: new Request(`${PAGES}/api/notion/..%2Fadmin`), env });
  assert.equal(traversal.status, 400);
});

test("mutating requests need same-origin Origin and a matching CSRF cookie/header", async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response(null, { status: 204 }); };
  const noOrigin = await onRequest({ request: new Request(`${PAGES}/api/notion/connection`, { method: "DELETE", headers: { cookie: "XSRF-TOKEN=t", "x-xsrf-token": "t" } }), env });
  assert.equal((await noOrigin.json()).code, "origin_rejected");
  const noCsrf = await onRequest({ request: new Request(`${PAGES}/api/notion/connection`, { method: "DELETE", headers: { origin: PAGES } }), env });
  assert.equal((await noCsrf.json()).code, "csrf_rejected");
  assert.equal(called, false);
  const ok = await onRequest({ request: new Request(`${PAGES}/api/notion/connection`, { method: "DELETE", headers: { origin: PAGES, cookie: "XSRF-TOKEN=t", "x-xsrf-token": "t" } }), env });
  assert.equal(ok.status, 204);
});

test("image uploads must be images; other writes must be JSON", async () => {
  globalThis.fetch = async () => Response.json({ assetId: "a" }, { status: 201 });
  const headers = { origin: PAGES, cookie: "XSRF-TOKEN=t", "x-xsrf-token": "t" };
  const png = await onRequest({ request: new Request(`${PAGES}/api/notion/assets?filename=a.png`, { method: "POST", headers: { ...headers, "content-type": "image/png" }, body: new Uint8Array([137, 80, 78, 71]) }), env });
  assert.equal(png.status, 201);
  const html = await onRequest({ request: new Request(`${PAGES}/api/notion/assets`, { method: "POST", headers: { ...headers, "content-type": "text/html" }, body: "<x>" }), env });
  assert.equal(html.status, 415);
  const formPublish = await onRequest({ request: new Request(`${PAGES}/api/notion/publish`, { method: "POST", headers: { ...headers, "content-type": "text/plain" }, body: "x" }), env });
  assert.equal(formPublish.status, 415);
});

test("OAuth: Notion's authorization URL stays external, backend-local redirects come back to Pages", async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers.get("cookie"), "SESSION=abc");
    if (String(url).endsWith("/api/notion/connect?returnTo=%2F")) return new Response(null, { status: 302, headers: { location: "https://api.notion.com/v1/oauth/authorize?client_id=x&state=s" } });
    return new Response(null, { status: 302, headers: { location: "https://backend.example.test/api/notion/status" } });
  };
  const connect = await onRequest({ request: new Request(`${PAGES}/api/notion/connect?returnTo=%2F`, { headers: { cookie: "SESSION=abc" } }), env });
  assert.equal(connect.headers.get("location"), "https://api.notion.com/v1/oauth/authorize?client_id=x&state=s");
  const local = await onRequest({ request: new Request(`${PAGES}/api/notion/callback?code=c&state=s`, { headers: { cookie: "SESSION=abc" } }), env });
  assert.equal(local.headers.get("location"), `${PAGES}/api/notion/status`);
});

test("responses are never cached and upstream failures are reported safely", async () => {
  globalThis.fetch = async () => Response.json({ connected: true }, { headers: { "cache-control": "public, max-age=600" } });
  const response = await onRequest({ request: new Request(`${PAGES}/api/notion/status`), env });
  assert.match(response.headers.get("cache-control"), /no-store/);
  globalThis.fetch = async () => { throw new Error("boom"); };
  const failed = await onRequest({ request: new Request(`${PAGES}/api/notion/status`), env });
  assert.equal(failed.status, 502);
  assert.equal((await failed.json()).code, "backend_unavailable");
});

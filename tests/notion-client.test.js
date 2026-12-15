import test from "node:test";
import assert from "node:assert/strict";

// Minimal browser globals for the client (session cookie auth, CSRF from GET /api/auth/csrf).
globalThis.window ??= { location: { href: "https://sketchizi.pages.dev/", pathname: "/", search: "", hash: "", origin: "https://sketchizi.pages.dev", assign() {} }, addEventListener() {}, localStorage: null };
const calls = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const path = String(url);
  calls.push({ path, init });
  if (path.includes("/api/health") || path.includes("warmup")) return Response.json({ ok: true });
  if (path === "/api/auth/csrf") return Response.json({ token: "csrf-1", headerName: "X-XSRF-TOKEN" });
  if (path === "/api/notion/status") return Response.json({ configured: true, connected: true, workspaceName: "Acme" });
  if (path.startsWith("/api/notion/publish") && init.method === "POST") return Response.json({ code: "publish_in_progress", error: "busy", jobId: "j-1" }, { status: 409 });
  if (path.startsWith("/api/notion/targets/") && init.method === "DELETE") return new Response(null, { status: 204 });
  if (path === "/api/notion/assets?filename=a.png") return Response.json({ assetId: "x" }, { status: 201 });
  return Response.json({ error: "nope", code: "not_found" }, { status: 404 });
};
const { notionClient, NotionApiError } = await import("../src/features/notion/notionClient.js");
test.after(() => { globalThis.fetch = originalFetch; });

test("reads status with the session cookie only", async () => {
  const status = await notionClient.status();
  assert.equal(status.workspaceName, "Acme");
  const call = calls.find((c) => c.path === "/api/notion/status");
  assert.equal(call.init.credentials, "same-origin");
  assert.equal(new Headers(call.init.headers).get("authorization"), null);
});

test("mutating calls carry the CSRF header; errors keep their code and details", async () => {
  await assert.rejects(notionClient.publish({ snapshotId: "s", destination: { mode: "CREATE", parentPageId: "p" }, idempotencyKey: "pub-12345678" }), (error) => {
    assert.ok(error instanceof NotionApiError);
    assert.equal(error.status, 409);
    assert.equal(error.code, "publish_in_progress");
    assert.equal(error.details.jobId, "j-1");
    return true;
  });
  const publish = calls.find((c) => c.path === "/api/notion/publish");
  assert.equal(new Headers(publish.init.headers).get("x-xsrf-token"), "csrf-1");
  assert.deepEqual(JSON.parse(publish.init.body), { snapshotId: "s", destination: { mode: "CREATE", parentPageId: "p" }, idempotencyKey: "pub-12345678" });
});

test("image uploads send the raw image with its type", async () => {
  const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" });
  assert.deepEqual(await notionClient.uploadAsset(blob, "a.png"), { assetId: "x" });
  const upload = calls.find((c) => c.path.startsWith("/api/notion/assets"));
  assert.equal(new Headers(upload.init.headers).get("content-type"), "image/png");
  assert.equal(upload.init.body, blob);
});

test("remove link is a DELETE of the mapping only", async () => {
  assert.equal(await notionClient.removeLink("t-1"), null);
  assert.ok(calls.some((c) => c.path === "/api/notion/targets/t-1" && c.init.method === "DELETE"));
});

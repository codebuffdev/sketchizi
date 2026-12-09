import assert from "node:assert/strict";
import test from "node:test";
import {
  STORAGE_MODES,
  __resetStorageTargetsForTests,
  getTargetHealth,
  saveCustomBackendConfig,
  setActiveStorageMode,
} from "../src/services/storage/storageTargets.js";
import { workspaceClient } from "../src/features/workspace/workspaceClient.js";
import { classifyFailure } from "../src/features/offline/syncEngine.js";
import { isRetryableSaveError } from "../src/features/workspace/syncView.js";
import { isOfflineFailure } from "../src/features/offline/diagramCache.js";

const realFetch = globalThis.fetch;

function useCustomSidecar() {
  __resetStorageTargetsForTests();
  saveCustomBackendConfig({ url: "http://localhost:8090" });
  setActiveStorageMode(STORAGE_MODES.CUSTOM);
}

test.afterEach(() => { globalThis.fetch = realFetch; __resetStorageTargetsForTests(); });

test("an unreachable sidecar is reported with the target and what to check, not the raw browser message", async () => {
  useCustomSidecar();
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  const error = await workspaceClient.listProjects().then(() => null, (e) => e);
  assert.ok(error, "the request must fail");
  assert.equal(error.code, "byodb_unreachable");
  assert.match(error.message, /Could not reach http:\/\/localhost:8090/);
  assert.match(error.message, /CORS/);
  assert.doesNotMatch(error.message, /^Failed to fetch$/);
  assert.equal(error.cause?.message, "Failed to fetch");
});

test("the friendlier error is still treated as a retryable network failure everywhere", async () => {
  useCustomSidecar();
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  const error = await workspaceClient.listProjects().then(() => null, (e) => e);
  assert.ok(error instanceof TypeError);
  assert.equal(classifyFailure(error), "retry");
  assert.equal(isRetryableSaveError(error), true);
  assert.equal(isOfflineFailure(error), true);
});

test("health follows real requests: unavailable on a network failure, connected once any response arrives", async () => {
  useCustomSidecar();
  assert.equal(getTargetHealth(STORAGE_MODES.CUSTOM).status, "unknown");
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await workspaceClient.listProjects().catch(() => {});
  const down = getTargetHealth(STORAGE_MODES.CUSTOM);
  assert.equal(down.status, "unavailable");
  assert.match(down.error, /Could not reach http:\/\/localhost:8090/);

  globalThis.fetch = async () => new Response(JSON.stringify({ projects: [] }), { status: 200, headers: { "content-type": "application/json" } });
  await workspaceClient.listProjects();
  assert.equal(getTargetHealth(STORAGE_MODES.CUSTOM).status, "connected");
});

test("an HTTP error from the sidecar is not an unreachable error and still marks the target reachable", async () => {
  useCustomSidecar();
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "boom" }), { status: 500, headers: { "content-type": "application/json" } });
  const error = await workspaceClient.listProjects().then(() => null, (e) => e);
  assert.ok(error);
  assert.notEqual(error.code, "byodb_unreachable");
  assert.equal(error.status, 500);
  assert.equal(getTargetHealth(STORAGE_MODES.CUSTOM).status, "connected");
});

test("when the sidecar answers a health GET but the request itself failed, the message says the sidecar is running", async () => {
  useCustomSidecar();
  globalThis.fetch = async (url) => {
    if (String(url).endsWith("/api/health/db")) return new Response("{}", { status: 200 });
    throw new TypeError("Failed to fetch");
  };
  const error = await workspaceClient.listProjects().then(() => null, (e) => e);
  assert.ok(error, "the request must fail");
  assert.equal(error.code, "byodb_unreachable", "it must still be retried like any network failure");
  assert.equal(error.reachable, true);
  assert.match(error.message, /sidecar at http:\/\/localhost:8090 is running/);
  assert.equal(getTargetHealth(STORAGE_MODES.CUSTOM).status, "connected");
});

test("a custom sidecar never receives the Idempotency-Key header (an unlisted CORS header blocks the whole request)", async () => {
  useCustomSidecar();
  let seen = null;
  globalThis.fetch = async (url, init) => { seen = { url: String(url), headers: new Headers(init.headers), body: init.body }; return new Response(JSON.stringify({ id: "d1" }), { status: 201, headers: { "content-type": "application/json" } }); };
  await workspaceClient.createDiagram({ projectId: "p1", name: "x (conflicted copy)", document: { elements: [] }, clientId: "c-123" });
  assert.equal(seen.headers.get("idempotency-key"), null);
  assert.match(seen.body, /"clientId":"c-123"/, "the client id still travels in the body");
});

test("the 'sidecar is running' message fits the 300-character limit the outbox keeps for lastError", async () => {
  useCustomSidecar();
  globalThis.fetch = async (url) => { if (String(url).endsWith("/api/health/db")) return new Response("{}"); throw new TypeError("Failed to fetch"); };
  const error = await workspaceClient.createDiagram({ projectId: "p1", name: "n", document: {}, clientId: "c" }).then(() => null, (e) => e);
  assert.ok(error.message.length <= 300, `message is ${error.message.length} chars`);
});

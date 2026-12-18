import test from "node:test";
import assert from "node:assert/strict";
import { getDbSyncView, isRetryableSaveError, nextRetryDelayMs } from "../src/features/workspace/syncView.js";

test("pending never claims to be saved", () => {
  assert.equal(getDbSyncView({ saveState: "pending" }).label, "Saving…");
  assert.notEqual(getDbSyncView({ saveState: "pending" }).tone, "saved");
  assert.equal(getDbSyncView({ saveState: "inactive" }).label, "Postgres");
});

test("saved, saving, conflict map to explicit labels", () => {
  assert.equal(getDbSyncView({ saveState: "saved" }).label, "Saved · Postgres");
  assert.equal(getDbSyncView({ saveState: "saving" }).disabled, true);
  const conflict = getDbSyncView({ saveState: "conflict" });
  assert.equal(conflict.action, "resolve");
  assert.equal(conflict.tone, "error");
});

test("retryable errors and offline browsers show Offline, rejected saves show Save failed", () => {
  assert.equal(getDbSyncView({ saveState: "error", retryable: true }).label, "Offline · retrying");
  assert.equal(getDbSyncView({ saveState: "error", retryable: true, retryInSec: 8 }).label, "Offline · retry 8s");
  assert.equal(getDbSyncView({ saveState: "error", online: false }).tone, "offline");
  assert.equal(getDbSyncView({ saveState: "error" }).label, "Save failed");
});

test("isRetryableSaveError separates transport failures from rejections", () => {
  assert.equal(isRetryableSaveError(new TypeError("Failed to fetch")), true);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { code: "workspace_timeout" })), true);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { status: 502 })), true);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { status: 504 })), true);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { status: 400 })), false);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { status: 413 })), false);
  assert.equal(isRetryableSaveError(Object.assign(new Error("x"), { status: 403 })), false);
});

test("retry delay backs off and caps at 30s plus jitter", () => {
  const none = () => 0;
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((n) => nextRetryDelayMs(n, none)), [2000, 4000, 8000, 16000, 30000, 30000]);
  assert.ok(nextRetryDelayMs(9, () => 1) <= 37500);
});

test("cloud target words the same states for the Cloud Workspace", () => {
  assert.equal(getDbSyncView({ saveState: "saved", target: "cloud" }).label, "Saved · Cloud");
  assert.match(getDbSyncView({ saveState: "saving", target: "cloud" }).title, /Cloud Workspace/);
  assert.equal(getDbSyncView({ saveState: "conflict", target: "cloud" }).action, "resolve");
  assert.equal(getDbSyncView({ saveState: "saved" }).label, "Saved · Postgres");
});

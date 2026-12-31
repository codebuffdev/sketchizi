import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { compressBody, compressedUploads } from "../src/features/workspace/compressedUpload.js";
import { createOnce, mayBeMade } from "../src/features/workspace/createKey.js";
import { isOnlySettling, openedScene } from "../src/features/workspace/openedScene.js";
import { askToKeepStorage } from "../src/services/storage/keepStorage.js";
import { parseDrawing } from "../src/fileSystem.js";

test("a new file keeps its key until the server has clearly answered", async () => {
  const keys = [];
  const fail = (error) => createOnce("a", async (key) => { keys.push(key); throw error; }).catch(() => {});
  await fail(new TypeError("Failed to fetch"));
  assert.ok(mayBeMade("a"));
  await fail(Object.assign(new Error(), { status: 504 }));
  await fail(Object.assign(new Error(), { status: 401 }));
  await createOnce("a", async (key) => { keys.push(key); });
  assert.equal(new Set(keys).size, 1, "every try is for the same file");
  assert.ok(!mayBeMade("a"));
  await fail(Object.assign(new Error(), { status: 409 }));
  assert.ok(!mayBeMade("a"), "refused: nothing was made");
  await createOnce("a", async (key) => { keys.push(key); });
  assert.equal(new Set(keys).size, 3, "another file has another key");
});

test("large uploads are compressed, short ones and those to a sidecar are not", async () => {
  const text = JSON.stringify({ text: "Übung ".repeat(5000) });
  const bytes = await compressBody(text);
  assert.ok(bytes.length < text.length / 10);
  assert.equal(gunzipSync(bytes).toString("utf8"), text);
  assert.equal(await compressBody("{}"), null);
  assert.equal(await compressBody(undefined), null);
  assert.ok(compressedUploads.allowedFor({ kind: "cloud" }));
  assert.ok(compressedUploads.allowedFor({ kind: "custom", url: "", dbUri: "postgres://x" }));
  assert.ok(!compressedUploads.allowedFor({ kind: "custom", url: "http://localhost:8090" }));
});

test("arrows the editor recalculates while a file opens are not an edit; anything else is", () => {
  const box = { id: "b", type: "rectangle", version: 1, versionNonce: 1 }, arrow = { id: "a", type: "arrow", version: 1, versionNonce: 1 };
  const opened = openedScene([box, arrow], 1000);
  const moved = { ...arrow, version: 2, versionNonce: 9 };
  const at = { now: 2000, inputAt: 500 };
  assert.ok(isOnlySettling(opened, [box, moved], at));
  assert.ok(!isOnlySettling(opened, [{ ...box, version: 2 }, moved], at), "a shape changed");
  assert.ok(!isOnlySettling(opened, [box], at), "the arrow was removed");
  assert.ok(!isOnlySettling(opened, [box, moved, { ...arrow, id: "a2" }], at), "an arrow was added");
  assert.ok(!isOnlySettling(opened, [box, moved], { now: 2000, inputAt: 1500 }), "after a click or a key");
  assert.ok(!isOnlySettling(opened, [box, moved], { now: 9000, inputAt: 500 }), "long after: someone else in a shared session");
  assert.ok(!isOnlySettling(undefined, [box, moved], at));
});

test("the browser is asked once to keep the drawings", async () => {
  const kept = new Map(), memory = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  let asked = 0;
  const storage = { persisted: async () => false, persist: async () => { asked += 1; return false; } };
  await askToKeepStorage({ storage, memory });
  await askToKeepStorage({ storage, memory });
  assert.equal(asked, 1);
  await askToKeepStorage({ storage: undefined, memory });
});

test("a file says how many of its shapes the editor cannot show", () => {
  const read = (elements) => parseDrawing(JSON.stringify({ type: "excalidraw", elements })).unreadable;
  assert.equal(read([{ id: "1", type: "rectangle" }, { id: "2", type: "text" }]), 0);
  assert.equal(read([{ id: "1", type: "rectangle" }, { id: "2", type: "hologram" }, { type: "rectangle" }, null]), 3);
});

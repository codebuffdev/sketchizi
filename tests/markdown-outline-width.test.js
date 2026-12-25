import test from "node:test";
import assert from "node:assert/strict";
import { OUTLINE_MAX, OUTLINE_MIN, OUTLINE_STORAGE_KEY, clampOutlineWidth, loadOutlineWidth, saveOutlineWidth } from "../src/features/markdown/outlineWidth.js";

const memory = (start = {}) => ({ data: { ...start }, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; }, removeItem(key) { delete this.data[key]; } });

test("the outline stays readable and leaves the page more than half", () => {
  assert.equal(clampOutlineWidth(10), OUTLINE_MIN);
  assert.equal(clampOutlineWidth(9000), OUTLINE_MAX);
  assert.equal(clampOutlineWidth(300.6, 2000), 301);
  assert.equal(clampOutlineWidth(450, 900), 405);
  assert.equal(clampOutlineWidth(450, 200), OUTLINE_MIN);
});

test("the chosen width is remembered; none, damaged or blocked storage means the normal width", () => {
  const storage = memory();
  assert.equal(loadOutlineWidth(storage), null);
  saveOutlineWidth(320, storage);
  assert.equal(loadOutlineWidth(storage), 320);
  saveOutlineWidth(null, storage);
  assert.deepEqual(storage.data, {});
  assert.equal(loadOutlineWidth(memory({ [OUTLINE_STORAGE_KEY]: "wide" })), null);
  const blocked = { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); } };
  assert.equal(loadOutlineWidth(blocked), null);
  assert.doesNotThrow(() => saveOutlineWidth(300, blocked));
});

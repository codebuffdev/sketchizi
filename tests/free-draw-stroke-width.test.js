import test from "node:test";
import assert from "node:assert/strict";
import { getFreeDrawStrokeWidthKey } from "../src/features/canvas/freeDrawStrokeWidth.js";

test("freedraw honors the current Excalidraw stroke width key", () => {
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidthKey: "thin" }), "thin");
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidthKey: "bold" }), "bold");
});

test("freedraw maps the legacy numeric dock width to the matching key", () => {
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidth: 1 }), "thin");
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidth: 2 }), "medium");
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidth: 4 }), "bold");
  assert.equal(getFreeDrawStrokeWidthKey({ currentItemStrokeWidth: 4, currentItemStrokeWidthKey: "medium" }), "bold");
  assert.equal(getFreeDrawStrokeWidthKey({}), "medium");
});

test("dock width patches keep the numeric width and the key the pen engine reads consistent", async () => {
  const { strokeWidthAppStatePatch } = await import("../src/features/canvas/strokeWidthKey.js");
  for (const [width, key] of [[1, "thin"], [2, "medium"], [4, "bold"]]) {
    const patch = strokeWidthAppStatePatch(width);
    assert.equal(patch.currentItemStrokeWidth, width);
    assert.equal(patch.currentItemStrokeWidthKey, key);
    // Whichever field a consumer reads, they resolve to the same pen width.
    assert.equal(getFreeDrawStrokeWidthKey(patch), key);
  }
  assert.deepEqual(strokeWidthAppStatePatch(NaN), { currentItemStrokeWidth: NaN });
});

test("pen widths grow in even steps and the default pen keeps its look", async () => {
  const { freeDrawStoredWidth, freeDrawDisplayWidth, getFreeDrawElementWidth } = await import("../src/features/canvas/freeDrawStrokeWidth.js");
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} vs ${expected}`);
  near(getFreeDrawElementWidth({}), 0.612);
  near(getFreeDrawElementWidth({ currentItemStrokeWidth: 2, currentItemStrokeWidthKey: "medium" }), 0.612);
  for (const px of [1, 2, 4, 6, 14]) {
    near(freeDrawStoredWidth(px) / px, 0.306);
    assert.equal(freeDrawDisplayWidth(freeDrawStoredWidth(px)), px, "a drawn stroke shows the width it was drawn with");
  }
  // 4 and 6 share Excalidraw's "bold" key, and used to come out the same.
  assert.ok(getFreeDrawElementWidth({ currentItemStrokeWidth: 6, currentItemStrokeWidthKey: "bold" }) > getFreeDrawElementWidth({ currentItemStrokeWidth: 4, currentItemStrokeWidthKey: "bold" }));
  near(getFreeDrawElementWidth({ currentItemStrokeWidthKey: "bold" }), freeDrawStoredWidth(4));
});

test("changing the width of a drawn stroke uses the same scale; other elements keep plain pixels", async () => {
  const { applyStylePatch } = await import("../src/features/canvas/gridFill.js");
  assert.ok(Math.abs(applyStylePatch({ type: "freedraw", strokeWidth: 0.612 }, { strokeWidth: 6 }).strokeWidth - 1.836) < 1e-9);
  assert.equal(applyStylePatch({ type: "freedraw", strokeWidth: 0.5 }, { opacity: 40 }).strokeWidth, 0.5);
  assert.equal(applyStylePatch({ type: "rectangle", strokeWidth: 2 }, { strokeWidth: 6 }).strokeWidth, 6);
});
